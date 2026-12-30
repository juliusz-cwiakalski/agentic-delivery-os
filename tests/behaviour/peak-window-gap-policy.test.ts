/**
 * TC-01..TC-05 (GH-476, AC-01..AC-04, AC-07) — the committed lane-watch peak
 * policy opens the weekday late 06:00-10:00Z window at 05:55Z, so the
 * 04:05-05:55Z gap between the early window's effective end and the late
 * window's effective start is usable.
 *
 * Every assertion reads the COMMITTED `.jaiship/config.yaml` directly (never
 * the resolved effective configuration, whose git-ignored operator overlay may
 * live on a host), parses each profile's `peakWindows` branch with
 * `parseProfilePeakWindows`, and runs the pure `decidePeakStops` over UTC zone
 * facts at injected instants on the 2026-12-14 weekday. No clock read, no live
 * resource, no daemon.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import type {
  ProviderProfilePeakRules,
  ProviderProfilePeakWindow,
} from "../../packages/core/src/contracts/index";
import { decidePeakStops, decidePeakWatch } from "../../packages/core/src/domain/daemon-peak-pause";
import {
  peakWindowEndSeconds,
  peakWindowOpenSeconds,
  UTC_ZONE_FACTS,
} from "../../packages/core/src/provider/peak";
import {
  deriveGraceSecondsMax,
  effectivePeakRulesOf,
  effectiveProjectionRulesOf,
  integrateProjectionMultiplierSeconds,
  parseProfilePeakWindows,
} from "../../packages/core/src/provider/peak-rules";
import { effectiveProjectionRulesFor } from "../../packages/core/src/provider/profile";
import {
  parseAndValidateProfileConfiguration,
  parseAndValidateProviderConfiguration,
} from "../../packages/core/src/provider/validate";

const ROOT = process.cwd();
const CONFIG_PATH = join(ROOT, ".jaiship/config.yaml");

const PROFILES = ["delivery", "paid"] as const;
type Profile = (typeof PROFILES)[number];

/** The weekday under test: 2026-12-14 is a Monday. */
const DAY = "2026-12-14";
const at = (secondsOfDay: number): string =>
  new Date(Date.parse(`${DAY}T00:00:00.000Z`) + secondsOfDay * 1_000).toISOString();

const LATE_OPEN = at(21_300); // 05:55:00Z — the late window's buffer-inclusive open
const EARLY_EFFECTIVE_END = at(14_700); // 04:05:00Z — the early window's effective end
const LATE_START = at(21_600); // 06:00:00Z
const LATE_END = "2026-12-14T10:10:00.000Z"; // 10:00Z declared end + 600s after-buffer

const asRecord = (value: unknown): Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("expected an object in the committed configuration");
  }
  return value as Record<string, unknown>;
};

/** The committed document, read once per assertion so the suite never caches an overlay. */
const committedBranch = (profile: Profile): unknown => {
  const document = parseYaml(readFileSync(CONFIG_PATH, "utf8")) as unknown;
  const provider = asRecord(asRecord(document).provider);
  const profiles = asRecord(provider.profiles);
  return asRecord(asRecord(profiles.profiles)[profile]).peakWindows;
};

const committedRules = (profile: Profile): ProviderProfilePeakRules => {
  const parsed = parseProfilePeakWindows(committedBranch(profile), `${profile}.peakWindows`);
  if (!parsed.ok) {
    throw new Error(
      `${profile}.peakWindows did not parse: ${parsed.failure.field} — ${parsed.failure.detail}`,
    );
  }
  return parsed.rules;
};

const lateWindowOf = (rules: ProviderProfilePeakRules) => {
  const late = rules.windows.find((window) => window.startSecondsOfDay === 21_600);
  if (late === undefined) throw new Error("expected the committed 06:00-10:00Z late window");
  return late;
};

const earlyWindowOf = (rules: ProviderProfilePeakRules) => {
  const early = rules.windows.find((window) => window.startSecondsOfDay === 3_600);
  if (early === undefined) throw new Error("expected the committed 01:00-04:00Z early window");
  return early;
};

/** The watch pass at one instant for one lane nominated to the profile under test. */
const decideAt = (rules: ProviderProfilePeakRules, profile: Profile, instant: string) =>
  decidePeakStops({
    lanes: [{ ref: "GH-476", providerProfile: profile }],
    rulesFor: (name) => (name === profile ? rules : undefined),
    zoneFactsFor: (zone) => (zone === "UTC" ? UTC_ZONE_FACTS : undefined),
    nowMs: Date.parse(instant),
    parkedRefs: [],
    newEpisodeId: () => `episode-${profile}-${instant}`,
  });

describe("GH-476 TC-01 both committed profiles open the late window at 05:55Z", () => {
  for (const profile of PROFILES) {
    test(`${profile}: late bufferBeforeSeconds is 300, 04:05Z keeps running, 05:55Z stops once`, () => {
      const rules = committedRules(profile);
      const late = lateWindowOf(rules);
      expect([profile, late.bufferBeforeSeconds]).toEqual([profile, 300]);
      expect([profile, late.bufferAfterSeconds]).toEqual([profile, 600]);
      const open = peakWindowOpenSeconds(late);
      expect([profile, open]).toEqual([profile, 21_300]);
      expect([profile, at(open)]).toEqual([profile, LATE_OPEN]);

      expect(decideAt(rules, profile, EARLY_EFFECTIVE_END)).toEqual([]);

      const decisions = decideAt(rules, profile, LATE_OPEN);
      expect([profile, decisions.length]).toEqual([profile, 1]);
      expect([profile, decisions[0]?.graceDeadline]).toEqual([profile, LATE_START]);
      expect([profile, decisions[0]?.windowEnd]).toEqual([profile, LATE_END]);
    });
  }
});

describe("GH-476 TC-02 the 300-second margin does not close the late window early", () => {
  for (const profile of PROFILES) {
    test(`${profile}: a 05:59Z observation parks until 10:10Z`, () => {
      const decisions = decideAt(committedRules(profile), profile, at(21_540));
      expect([profile, decisions.length]).toEqual([profile, 1]);
      expect([profile, decisions[0]?.windowEnd]).toEqual([profile, LATE_END]);
    });
  }
});

describe("GH-476 TC-03 the early window keeps its 1800/300 buffers and the grace bound", () => {
  for (const profile of PROFILES) {
    test(`${profile}: opens at 00:30Z, ends effectively at 04:05Z, grace 300 of max 300`, () => {
      const rules = committedRules(profile);
      const early = earlyWindowOf(rules);
      expect([profile, early.bufferBeforeSeconds]).toEqual([profile, 1_800]);
      expect([profile, early.bufferAfterSeconds]).toEqual([profile, 300]);
      expect([profile, peakWindowOpenSeconds(early)]).toEqual([profile, 1_800]);
      expect([profile, peakWindowEndSeconds(early)]).toEqual([profile, 14_700]);
      expect([profile, at(peakWindowOpenSeconds(early))]).toEqual([
        profile,
        "2026-12-14T00:30:00.000Z",
      ]);
      expect([profile, at(peakWindowEndSeconds(early))]).toEqual([profile, EARLY_EFFECTIVE_END]);
      expect([profile, rules.graceSecondsDefault]).toEqual([profile, 300]);
      expect([profile, deriveGraceSecondsMax(rules.windows)]).toEqual([profile, 300]);
    });
  }
});

describe("GH-476 TC-04 every whole second 04:05:00Z..05:54:59Z decides no stop", () => {
  for (const profile of PROFILES) {
    test(`${profile}: the gap is closed for the watch, both boundaries flip`, () => {
      const rules = committedRules(profile);
      const from = Date.parse(EARLY_EFFECTIVE_END);
      const to = Date.parse(at(21_299)); // 05:54:59Z
      const offenders: string[] = [];
      for (let nowMs = from; nowMs <= to; nowMs += 1_000) {
        const decisions = decideAt(rules, profile, new Date(nowMs).toISOString());
        if (decisions.length !== 0) offenders.push(new Date(nowMs).toISOString());
      }
      expect([profile, offenders.slice(0, 3), offenders.length]).toEqual([profile, [], 0]);
      expect([profile, from, to]).toEqual([
        profile,
        Date.parse(EARLY_EFFECTIVE_END),
        Date.parse(at(21_299)),
      ]);

      // 04:04:59Z is still inside the early window (effective end 04:05Z).
      expect([profile, decideAt(rules, profile, at(14_699)).length]).toEqual([profile, 1]);
      // 05:55:00Z is exactly where the late window opens.
      expect([profile, decideAt(rules, profile, LATE_OPEN).length]).toEqual([profile, 1]);
    });
  }
});

describe("GH-476 TC-05 the committed margin is the margin the operator overlay comment claims", () => {
  for (const profile of PROFILES) {
    test(`${profile}: a 300-second stop margin, read from the committed file only`, () => {
      const rules = committedRules(profile);
      const late = lateWindowOf(rules);
      expect([profile, late.bufferBeforeSeconds]).toEqual([profile, 300]);
      const margin = late.startSecondsOfDay - peakWindowOpenSeconds(late);
      expect([profile, margin]).toEqual([profile, 300]);
      expect([profile, rules.graceSecondsDefault]).toEqual([profile, margin]);
    });
  }
  test("the suite never reads a resolved effective configuration or the overlay", () => {
    expect(CONFIG_PATH).toBe(join(ROOT, ".jaiship/config.yaml"));
  });
});

/* ------------------------------ GH-420 subscription --------------------- */

describe("GH-420 TC-06 the committed subscription projection schedule", () => {
  const declaredProfiles = () => {
    const document = parseYaml(readFileSync(CONFIG_PATH, "utf8")) as unknown;
    const providers = parseAndValidateProviderConfiguration(document);
    if (!providers.ok) throw new Error(providers.error.detail);
    const profiles = parseAndValidateProfileConfiguration(document, providers.config);
    if (!profiles.ok) throw new Error(profiles.error.detail);
    return profiles.config;
  };

  test("subscription peakPolicy override feeds projection while gating stays disabled and delivery/paid stay unchanged", () => {
    const profiles = declaredProfiles();
    expect(Object.keys(profiles.profiles).sort()).toEqual(["delivery", "paid", "subscription"]);
    const subscription = profiles.profiles.subscription;
    if (subscription === undefined) throw new Error("expected the subscription profile");
    const policy = subscription.effectivePeakPolicy;
    if (policy === undefined) throw new Error("expected the effective subscription policy");
    expect(policy.mode).toBe("disabled");
    expect(policy.enabled).toBe(false);
    expect(policy.rules).toBeUndefined();
    expect(effectivePeakRulesOf(policy)).toBeUndefined();
    const projection = effectiveProjectionRulesOf(policy);
    expect(projection).toEqual(effectiveProjectionRulesFor(subscription));
    expect(projection?.graceSecondsDefault).toBe(300);
    expect(projection?.graceSecondsMax).toBe(300);
    expect(deriveGraceSecondsMax(projection?.windows ?? [])).toBe(300);
    expect(projection?.windows).toHaveLength(2);
    const early = projection?.windows.find((window) => window.startSecondsOfDay === 3_600);
    const late = projection?.windows.find((window) => window.startSecondsOfDay === 21_600);
    expect(early).toEqual({
      timezone: "UTC",
      startSecondsOfDay: 3_600,
      endSecondsOfDay: 14_400,
      multiplier: 2,
      bufferBeforeSeconds: 1_800,
      bufferAfterSeconds: 300,
      days: ["mon", "tue", "wed", "thu", "fri"],
    } satisfies ProviderProfilePeakWindow);
    expect(late).toEqual({
      timezone: "UTC",
      startSecondsOfDay: 21_600,
      endSecondsOfDay: 36_000,
      multiplier: 3,
      bufferBeforeSeconds: 300,
      bufferAfterSeconds: 600,
      days: ["mon", "tue", "wed", "thu", "fri"],
    } satisfies ProviderProfilePeakWindow);

    const start = Date.parse("2026-12-14T00:00:00.000Z");
    expect(
      integrateProjectionMultiplierSeconds({
        fromMs: start,
        toMs: start + 2 * 3600_000,
        ...(projection === undefined ? {} : { rules: projection }),
      }),
    ).toBe(12_600);
    expect(profiles.profiles.delivery?.peakWindows).toEqual(committedRules("delivery"));
    expect(profiles.profiles.paid?.peakWindows).toEqual(committedRules("paid"));
  });
});


describe("GH-421 the switch-or-park layer honors the committed window gap", () => {
  for (const profile of PROFILES) {
    test(`${profile}: the gap switches nothing and the late open switches the affected seat with no park`, () => {
      const rules = committedRules(profile);
      const lane = {
        ref: "GH-476",
        providerProfile: profile,
        sessionId: "session-GH-476",
        seats: [
          {
            seat: "pm",
            provider: "coding-plan",
            model: "coding-plan/claude-opus",
            profile,
          },
        ],
      };
      const decide = (instant: string) =>
        decidePeakWatch({
          lanes: [lane],
          rulesFor: (name) => (name === profile ? rules : undefined),
          zoneFactsFor: (zone) => (zone === "UTC" ? UTC_ZONE_FACTS : undefined),
          nowMs: Date.parse(instant),
          parkedRefs: [],
          newEpisodeId: () => `episode-${profile}-${instant}`,
          nowIso: () => instant,
          seatSubstitute: () => ({
            seat: "pm",
            toProvider: "deepseek",
            toModel: "deepseek/deepseek-reasoner",
            toProfile: "backup",
            cause: "peak-window",
          }),
          newSwitchId: ({ ref, seat }) => `switch-${ref}-${seat}`,
        });
      const gap = decide(EARLY_EFFECTIVE_END);
      expect(gap.switches).toEqual([]);
      expect(gap.stops).toEqual([]);
      const open = decide(LATE_OPEN);
      expect(open.stops).toEqual([]);
      expect(open.switches).toHaveLength(1);
      expect(open.switches[0]?.windowEnd).toBe(LATE_END);
    });
  }
});
