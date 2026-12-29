/**
 * GH-529 TC-01 / TC-04 — central provider peak defaults, per-profile peakPolicy
 * resolution and the fail-closed override validation matrix.
 *
 * Pure configuration suite: consumes declared configuration documents through
 * the delivered parsers and effective-policy resolver. No clock read, network,
 * or state write occurs.
 */
import { describe, expect, test } from "bun:test";
import type {
  EffectivePeakPolicy,
  ProviderConfiguration,
  ProviderProfile,
  ProviderProfilePeakRules,
} from "../../packages/core/src/contracts/index";
import { PRODUCTION_DEFAULTS } from "../../packages/core/src/config/defaults";
import { resolveConfig } from "../../packages/core/src/index";
import {
  effectivePeakPolicyZoneNames,
  effectivePeakRulesOf,
  effectiveProjectionRulesOf,
  parseProfilePeakWindows,
  resolveEffectivePeakPolicy,
} from "../../packages/core/src/provider/peak-rules";
import {
  parseAndValidateProfileConfiguration,
  parseProfileConfiguration,
  parseProviderConfiguration,
} from "../../packages/core/src/provider/validate";

const SEAT = { model: "deepseek-chat", pacingClass: "execution", capability: "text-only" };

const entry = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  class: "pay-per-token",
  ...extra,
});

const providerDocument = (
  profile: Record<string, unknown>,
  options: {
    readonly entries?: Record<string, unknown>;
    readonly peakDefaults?: Record<string, unknown>;
    readonly profileName?: string;
  } = {},
): Record<string, unknown> => {
  const name = options.profileName ?? "p";
  return {
    provider: {
      credentials: {},
      entries: {
        deepseek: entry(),
        "zai-coding-plan": entry({
          class: "subscription",
          peak: {
            timezone: "UTC",
            startSecondsOfDay: 21600,
            endSecondsOfDay: 36000,
            bufferSeconds: 7200,
          },
        }),
        ...(options.entries ?? {}),
      },
      chains: {},
      peakDefaults: options.peakDefaults ?? PRODUCTION_DEFAULTS.provider.peakDefaults,
      profiles: {
        tiers: { t: {} },
        profiles: {
          [name]: {
            tier: "t",
            providers: ["deepseek"],
            seats: { pm: SEAT },
            ...profile,
          },
        },
        preferenceChain: { base: name, fallbacks: [] },
      },
    },
  };
};

const providerConfigOf = (values: unknown): ProviderConfiguration => {
  const parsed = parseProviderConfiguration(values);
  if (!parsed.ok) throw new Error(`provider branch refused: ${parsed.error.detail}`);
  return parsed.config;
};

const parsedProfile = (
  document: unknown,
  name = "p",
): {
  readonly profile: ProviderProfile;
  readonly policy: EffectivePeakPolicy;
  readonly providers: ProviderConfiguration;
} => {
  const providers = providerConfigOf(document);
  const parsed = parseAndValidateProfileConfiguration(document, providers);
  if (!parsed.ok) throw new Error(`profile branch refused: ${parsed.error.detail}`);
  const profile = parsed.config.profiles[name];
  if (profile === undefined) throw new Error(`profile ${name} missing`);
  const policy = profile.effectivePeakPolicy;
  if (policy === undefined) throw new Error("effective policy missing");
  return { profile, policy, providers };
};

const refusalOf = (document: unknown) => {
  const providers = providerConfigOf(document);
  const parsed = parseAndValidateProfileConfiguration(document, providers);
  if (parsed.ok) throw new Error("expected profile refusal");
  return parsed.error;
};

const rulesEqual = (actual: ProviderProfilePeakRules | undefined, expected: unknown) => {
  expect(actual).toEqual(expected);
};

const window = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  timezone: "UTC",
  startSecondsOfDay: 3600,
  endSecondsOfDay: 7200,
  multiplier: 2,
  bufferBeforeSeconds: 300,
  bufferAfterSeconds: 300,
  ...extra,
});

/* --------------------------------- TC-01 --------------------------------- */

describe("GH-529 TC-01 effective policy resolution modes", () => {
  test("a DeepSeek-only profile inherits the two shipped central windows and grace 300/300", () => {
    const resolved = resolveConfig();
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const document = {
      provider: {
        ...(resolved.value.values.provider as Record<string, unknown>),
        entries: {
          ...((resolved.value.values.provider as Record<string, unknown>).entries as Record<
            string,
            unknown
          >),
          deepseek: entry(),
        },
        profiles: {
          tiers: { t: {} },
          profiles: {
            p: {
              tier: "t",
              providers: ["deepseek"],
              seats: { pm: SEAT },
            },
          },
          preferenceChain: { base: "p", fallbacks: [] },
        },
      },
    };
    const { policy } = parsedProfile(document);
    expect(policy.mode).toBe("inherited");
    expect(policy.enabled).toBe(true);
    expect(policy.rules).toEqual({
      windows: [
        {
          timezone: "UTC",
          startSecondsOfDay: 3600,
          endSecondsOfDay: 14400,
          multiplier: 2,
          bufferBeforeSeconds: 1800,
          bufferAfterSeconds: 300,
          days: ["mon", "tue", "wed", "thu", "fri"],
        },
        {
          timezone: "UTC",
          startSecondsOfDay: 21600,
          endSecondsOfDay: 36000,
          multiplier: 2,
          bufferBeforeSeconds: 300,
          bufferAfterSeconds: 600,
          days: ["mon", "tue", "wed", "thu", "fri"],
        },
      ],
      graceSecondsDefault: 300,
      graceSecondsMax: 300,
    });
  });

  test("a mixed [zai-coding-plan, deepseek] profile inherits central plus converted legacy windows with central-derived grace bound", () => {
    const document = providerDocument({ providers: ["zai-coding-plan", "deepseek"] });
    const { policy } = parsedProfile(document);
    expect(policy.mode).toBe("inherited");
    expect(policy.enabled).toBe(true);
    expect(policy.rules?.windows).toHaveLength(3);
    const converted = policy.rules?.windows[0];
    expect(converted).toEqual({
      timezone: "UTC",
      startSecondsOfDay: 21600,
      endSecondsOfDay: 36000,
      multiplier: 1,
      bufferBeforeSeconds: 7200,
      bufferAfterSeconds: 0,
    });
    expect(policy.rules?.windows.slice(1)).toEqual([
      {
        timezone: "UTC",
        startSecondsOfDay: 3600,
        endSecondsOfDay: 14400,
        multiplier: 2,
        bufferBeforeSeconds: 1800,
        bufferAfterSeconds: 300,
        days: ["mon", "tue", "wed", "thu", "fri"],
      },
      {
        timezone: "UTC",
        startSecondsOfDay: 21600,
        endSecondsOfDay: 36000,
        multiplier: 2,
        bufferBeforeSeconds: 300,
        bufferAfterSeconds: 600,
        days: ["mon", "tue", "wed", "thu", "fri"],
      },
    ]);
    expect(policy.rules?.graceSecondsDefault).toBe(300);
    expect(policy.rules?.graceSecondsMax).toBe(300);
  });

  test("explicit legacy peakWindows resolve as overridden without merging central defaults", () => {
    const document = providerDocument({
      peakWindows: { graceSeconds: 60, windows: [window()] },
    });
    const { profile, policy } = parsedProfile(document);
    const legacy = profile.peakWindows;
    expect(legacy).toBeDefined();
    expect(policy.mode).toBe("overridden");
    expect(policy.enabled).toBe(true);
    rulesEqual(policy.rules, legacy);
    expect(policy.rules?.windows).toHaveLength(1);
  });

  test("peakPolicy.override replaces inherited defaults completely", () => {
    const document = providerDocument({
      peakPolicy: {
        override: {
          graceSeconds: 45,
          windows: [
            window({
              startSecondsOfDay: 1000,
              endSecondsOfDay: 2000,
              multiplier: 3,
              bufferBeforeSeconds: 50,
              bufferAfterSeconds: 45,
            }),
          ],
        },
      },
    });
    const { policy } = parsedProfile(document);
    expect(policy.mode).toBe("overridden");
    expect(policy.enabled).toBe(true);
    expect(policy.rules).toEqual({
      windows: [
        {
          timezone: "UTC",
          startSecondsOfDay: 1000,
          endSecondsOfDay: 2000,
          multiplier: 3,
          bufferBeforeSeconds: 50,
          bufferAfterSeconds: 45,
        },
      ],
      graceSecondsDefault: 45,
      graceSecondsMax: 45,
    });
  });

  test("peakPolicy.enabled false without a schedule resolves disabled with no rules and no projectionRules", () => {
    const { policy } = parsedProfile(providerDocument({ peakPolicy: { enabled: false } }));
    expect(policy).toEqual({ mode: "disabled", enabled: false });
    expect(policy.rules).toBeUndefined();
    expect(policy.projectionRules).toBeUndefined();
    expect(effectivePeakRulesOf(policy)).toBeUndefined();
    expect(effectiveProjectionRulesOf(policy)).toBeUndefined();
    expect(effectivePeakPolicyZoneNames(policy)).toEqual([]);
  });

  test("peakPolicy.enabled false with a declared schedule retains projectionRules while gating stays off", () => {
    const expectedProjection = {
      windows: [
        {
          timezone: "UTC",
          startSecondsOfDay: 3600,
          endSecondsOfDay: 7200,
          multiplier: 2,
          bufferBeforeSeconds: 300,
          bufferAfterSeconds: 300,
        },
      ],
      graceSecondsDefault: 60,
      graceSecondsMax: 300,
    };
    const legacy = parsedProfile(
      providerDocument({
        peakWindows: { graceSeconds: 60, windows: [window()] },
        peakPolicy: { enabled: false },
      }),
    ).policy;
    expect(legacy).toEqual({
      mode: "disabled",
      enabled: false,
      projectionRules: expectedProjection,
    });
    expect(legacy.rules).toBeUndefined();
    expect(effectivePeakRulesOf(legacy)).toBeUndefined();
    expect(effectiveProjectionRulesOf(legacy)).toEqual(expectedProjection);
    expect(effectivePeakPolicyZoneNames(legacy)).toEqual([]);

    const override = parsedProfile(
      providerDocument({
        peakPolicy: {
          enabled: false,
          override: { graceSeconds: 60, windows: [window()] },
        },
      }),
    ).policy;
    expect(override).toEqual({
      mode: "disabled",
      enabled: false,
      projectionRules: expectedProjection,
    });
    expect(override.rules).toBeUndefined();
    expect(effectivePeakRulesOf(override)).toBeUndefined();
    expect(effectiveProjectionRulesOf(override)).toEqual(expectedProjection);
    expect(effectivePeakPolicyZoneNames(override)).toEqual([]);
  });

  test("a disabled policy with an invalid override or both override and peakWindows refuses", () => {
    const both = refusalOf(
      providerDocument({
        peakWindows: { graceSeconds: 60, windows: [window()] },
        peakPolicy: {
          enabled: false,
          override: { graceSeconds: 60, windows: [window()] },
        },
      }),
    );
    expect(both.code).toBe("provider.profile.invalid");
    expect(both.field).toBe("profiles.p.peakPolicy");

    const providers = providerConfigOf(providerDocument({}));
    const parsedWindows = parseProfilePeakWindows({ graceSeconds: 60, windows: [window()] });
    if (!parsedWindows.ok) throw new Error(parsedWindows.failure.detail);
    const programmatic = resolveEffectivePeakPolicy(
      {
        name: "p",
        providers: ["deepseek"],
        peakWindows: parsedWindows.rules,
        peakPolicy: {
          enabled: false,
          override: {
            graceSeconds: parsedWindows.rules.graceSecondsDefault,
            windows: parsedWindows.rules.windows,
          },
        },
      },
      providers,
    );
    expect(programmatic.ok).toBe(false);
    if (programmatic.ok) return;
    expect(programmatic.failure.field).toBe("profiles.p.peakPolicy");
  });

  test("a legacy-entry-only profile converts one window with zero grace default and max", () => {
    const document = providerDocument(
      { providers: ["legacy-only"] },
      {
        peakDefaults: {},
        entries: {
          "legacy-only": entry({
            peak: {
              timezone: "UTC",
              startSecondsOfDay: 25200,
              endSecondsOfDay: 28800,
              bufferSeconds: 600,
              days: ["mon", "tue"],
            },
          }),
        },
      },
    );
    const { policy } = parsedProfile(document);
    expect(policy.mode).toBe("inherited");
    expect(policy.rules).toEqual({
      windows: [
        {
          timezone: "UTC",
          startSecondsOfDay: 25200,
          endSecondsOfDay: 28800,
          multiplier: 1,
          bufferBeforeSeconds: 600,
          bufferAfterSeconds: 0,
          days: ["mon", "tue"],
        },
      ],
      graceSecondsDefault: 0,
      graceSecondsMax: 0,
    });
  });

  test("both peakPolicy.override and legacy peakWindows refuse at profiles.<name>.peakPolicy", () => {
    const document = providerDocument({
      peakWindows: { graceSeconds: 60, windows: [window()] },
      peakPolicy: { override: { graceSeconds: 60, windows: [window()] } },
    });
    const error = refusalOf(document);
    expect(error.code).toBe("provider.profile.invalid");
    expect(error.field).toBe("profiles.p.peakPolicy");
    expect(error.detail).toContain("both override and peakWindows");
  });

  test("inherited duplicate span+days across contributing providers refuses fail-closed", () => {
    const duplicateWindow = {
      timezone: "UTC",
      startSecondsOfDay: 3600,
      endSecondsOfDay: 7200,
      multiplier: 2,
      bufferBeforeSeconds: 300,
      bufferAfterSeconds: 300,
      days: ["mon", "tue", "wed", "thu", "fri"],
    };
    const document = providerDocument(
      { providers: ["alpha", "beta"] },
      {
        entries: { alpha: entry(), beta: entry() },
        peakDefaults: {
          alpha: { graceSeconds: 300, windows: [duplicateWindow] },
          beta: { graceSeconds: 300, windows: [duplicateWindow] },
        },
      },
    );
    const error = refusalOf(document);
    expect(error.code).toBe("provider.profile.invalid");
    expect(error.field).toBe("profiles.p.providers");
    expect(error.detail).toContain("duplicate");
  });

  test("a programmatic profile resolves through the pure resolver against parsed providers", () => {
    const providers = providerConfigOf(
      providerDocument({}, { peakDefaults: PRODUCTION_DEFAULTS.provider.peakDefaults }),
    );
    const result = resolveEffectivePeakPolicy(
      {
        name: "p",
        providers: ["deepseek"],
      },
      providers,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.policy.mode).toBe("inherited");
    expect(result.policy.rules?.windows).toHaveLength(2);
  });

  test("malformed central peakDefaults refuse at provider parse time", () => {
    const invalidZone = providerDocument(
      {},
      {
        peakDefaults: {
          deepseek: { graceSeconds: 300, windows: [window({ timezone: "Europe/" })] },
        },
      },
    );
    const parsed = parseProviderConfiguration(invalidZone);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.error.detail).toBe("peakDefaults.deepseek.windows[0].timezone");
    }
    const emptyWindows = providerDocument(
      {},
      {
        peakDefaults: {
          deepseek: { graceSeconds: 300, windows: [] },
        },
      },
    );
    const emptyParsed = parseProviderConfiguration(emptyWindows);
    expect(emptyParsed.ok).toBe(false);
    if (!emptyParsed.ok) {
      expect(emptyParsed.error.detail).toBe("peakDefaults.deepseek.windows");
    }
  });
});

/* --------------------------------- TC-04 --------------------------------- */

describe("GH-529 TC-04 override fail-closed validation matrix", () => {
  const overrideProfile = (override: unknown, extra: Record<string, unknown> = {}) =>
    providerDocument({ peakPolicy: { override }, ...extra });

  const expectOverrideRefusal = (override: unknown, expectedField: string): void => {
    const parsed = parseProfileConfiguration(overrideProfile(override));
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.error.code).toBe("provider.profile.invalid");
    expect(parsed.error.field).toBe(expectedField);
  };

  test("syntax-invalid timezone literal Europe/ refuses naming the override window timezone", () => {
    expectOverrideRefusal(
      { graceSeconds: 60, windows: [window({ timezone: "Europe/" })] },
      "profiles.p.peakPolicy.override.windows[0].timezone",
    );
  });

  test("malformed days lists refuse naming the days field", () => {
    for (const days of [["mon", "mon"], [], ["funday"], "mon"]) {
      expectOverrideRefusal(
        { graceSeconds: 60, windows: [window({ days })] },
        "profiles.p.peakPolicy.override.windows[0].days",
      );
    }
  });

  test("out-of-range start/end and end at or before start refuse naming the window field", () => {
    expectOverrideRefusal(
      { graceSeconds: 60, windows: [window({ startSecondsOfDay: -1 })] },
      "profiles.p.peakPolicy.override.windows[0].startSecondsOfDay",
    );
    expectOverrideRefusal(
      { graceSeconds: 60, windows: [window({ startSecondsOfDay: 86400 })] },
      "profiles.p.peakPolicy.override.windows[0].startSecondsOfDay",
    );
    expectOverrideRefusal(
      { graceSeconds: 60, windows: [window({ startSecondsOfDay: 7200, endSecondsOfDay: 7200 })] },
      "profiles.p.peakPolicy.override.windows[0].endSecondsOfDay",
    );
  });

  test("negative or non-integer buffers refuse naming the buffer field", () => {
    expectOverrideRefusal(
      { graceSeconds: 60, windows: [window({ bufferBeforeSeconds: -1 })] },
      "profiles.p.peakPolicy.override.windows[0].bufferBeforeSeconds",
    );
    expectOverrideRefusal(
      { graceSeconds: 60, windows: [window({ bufferAfterSeconds: 1.5 })] },
      "profiles.p.peakPolicy.override.windows[0].bufferAfterSeconds",
    );
  });

  test("non-positive grace or grace above the derived smallest buffer refuses at the grace field", () => {
    expectOverrideRefusal(
      { graceSeconds: 0, windows: [window({ bufferBeforeSeconds: 300, bufferAfterSeconds: 300 })] },
      "profiles.p.peakPolicy.override.graceSeconds",
    );
    expectOverrideRefusal(
      {
        graceSeconds: 301,
        windows: [window({ bufferBeforeSeconds: 300, bufferAfterSeconds: 300 })],
      },
      "profiles.p.peakPolicy.override.graceSeconds",
    );
    // A second window with the smallest 150 buffer bounds the derived max.
    expectOverrideRefusal(
      {
        graceSeconds: 200,
        windows: [
          window({ bufferBeforeSeconds: 300, bufferAfterSeconds: 300 }),
          window({
            startSecondsOfDay: 10000,
            endSecondsOfDay: 12000,
            bufferBeforeSeconds: 150,
            bufferAfterSeconds: 150,
          }),
        ],
      },
      "profiles.p.peakPolicy.override.graceSeconds",
    );
  });

  test("empty windows and exact-duplicate span+days refuse naming the windows field", () => {
    expectOverrideRefusal(
      { graceSeconds: 60, windows: [] },
      "profiles.p.peakPolicy.override.windows",
    );
    expectOverrideRefusal(
      { graceSeconds: 60, windows: [window(), window()] },
      "profiles.p.peakPolicy.override.windows[1]",
    );
  });

  test("non-boolean enabled and unknown policy keys refuse naming the offending field", () => {
    const nonBoolean = providerDocument({ peakPolicy: { enabled: "no" } });
    const parsed = parseProfileConfiguration(nonBoolean);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.error.code).toBe("provider.profile.invalid");
      expect(parsed.error.field).toBe("profiles.p.peakPolicy.enabled");
    }
    const unknownKey = providerDocument({ peakPolicy: { enabled: true, extra: 1 } });
    const unknownParsed = parseProfileConfiguration(unknownKey);
    expect(unknownParsed.ok).toBe(false);
    if (!unknownParsed.ok) {
      expect(unknownParsed.error.code).toBe("provider.profile.invalid");
      expect(unknownParsed.error.field).toBe("profiles.p.peakPolicy.extra");
    }
  });

  test("a grammar-valid unknown IANA zone Mars/Olympus parses and is enumerated for the composition edge", () => {
    const document = overrideProfile({
      graceSeconds: 60,
      windows: [window({ timezone: "Mars/Olympus" })],
    });
    const { policy } = parsedProfile(document);
    expect(policy.mode).toBe("overridden");
    expect(policy.rules?.windows[0]?.timezone).toBe("Mars/Olympus");
    expect(effectivePeakPolicyZoneNames(policy)).toEqual(["Mars/Olympus"]);
  });

  test("legacy peakWindows parser remains accepted and validates unchanged", () => {
    const parsed = parseProfilePeakWindows({
      graceSeconds: 60,
      windows: [window()],
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.rules.graceSecondsDefault).toBe(60);
      expect(parsed.rules.graceSecondsMax).toBe(300);
    }
  });
});
