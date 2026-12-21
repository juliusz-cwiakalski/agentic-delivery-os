/**
 * TC-WDAY-001..010, 031, 032 — the declared-zone civil-weekday day gate
 * (GH-382, F-2, DM-3, AC-F1-2..AC-F2-4, AC-F6-1..AC-F6-2, NFR-7, NFR-8).
 *
 * Every verdict injects its instant and its zone facts: the counting zone port
 * (`tests/fixtures/provider/zone-port.ts`) binds the declared zone, and no
 * real clock, host zone database, environment read, network call or sleep
 * participates. The provider rail is asserted through `evaluatePeakWindow` and
 * the lane rail through `peakWindowOpenAt`; both consume the one shared
 * predicate before the buffer-inclusive open test.
 */
import { describe, expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import type { ProviderProfilePeakRules } from "../../packages/core/src/contracts/index";
import { peakWindowOpenAt } from "../../packages/core/src/domain/daemon-peak-pause";
import { resolveConfig } from "../../packages/core/src/index";
import { combineProviderConditions } from "../../packages/core/src/provider/conditions";
import {
  bindZoneFacts,
  evaluatePeakWindow,
  peakWindowEndInstantMs,
  UTC_ZONE_FACTS,
} from "../../packages/core/src/provider/peak";
import {
  parseAndValidateProfileConfiguration,
  parseAndValidateProviderConfiguration,
} from "../../packages/core/src/provider/validate";
import {
  BERLIN_STEPS,
  createCountingZonePort,
  HONOLULU_STEPS,
  TOKYO_STEPS,
  UTC_FACTS,
} from "../fixtures/provider/zone-port";

const WHOLE_DAY = {
  timezone: "UTC",
  startSecondsOfDay: 0,
  endSecondsOfDay: 86399,
  bufferSeconds: 0,
} as const;

const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri"] as const;
const WEEKEND = ["sat", "sun"] as const;

const rulesOf = (
  windows: ProviderProfilePeakRules["windows"],
  graceSecondsDefault = 0,
): ProviderProfilePeakRules => ({
  windows,
  graceSecondsDefault,
  graceSecondsMax: 0,
});

const profileWindow = (
  overrides: Partial<ProviderProfilePeakRules["windows"][number]> = {},
): ProviderProfilePeakRules["windows"][number] => ({
  timezone: "UTC",
  startSecondsOfDay: 0,
  endSecondsOfDay: 86399,
  multiplier: 1,
  bufferBeforeSeconds: 0,
  bufferAfterSeconds: 0,
  ...overrides,
});

const at = (iso: string): number => Date.parse(iso);

describe("TC-WDAY-002 a non-governed weekday is exactly clear", () => {
  test("a weekend set on a Monday clears with no park, expiry or window end", () => {
    const window = { ...WHOLE_DAY, days: WEEKEND };
    const monday = at("2026-06-01T07:00:00Z"); // Monday
    expect(evaluatePeakWindow(window, monday)).toEqual({ status: "clear" });
    expect(evaluatePeakWindow(window, at("2026-06-02T07:00:00Z"))).toEqual({ status: "clear" });
    // Omitting exactly one day is honoured: the membership is a real set test.
    const omitMonday = { ...WHOLE_DAY, days: ["tue", "wed", "thu", "fri"] as const };
    expect(evaluatePeakWindow(omitMonday, monday)).toEqual({ status: "clear" });
  }, 30_000);
});

describe("TC-WDAY-005 the non-UTC zone's civil weekday governs both sides of its midnight", () => {
  const tokyo = createCountingZonePort({ "Asia/Tokyo": TOKYO_STEPS });
  const honolulu = createCountingZonePort({ "Pacific/Honolulu": HONOLULU_STEPS });
  const tokyoFacts = bindZoneFacts("Asia/Tokyo", tokyo);
  const honoluluFacts = bindZoneFacts("Pacific/Honolulu", honolulu);

  test("Asia/Tokyo: 23:59:58 local is Monday, the next second is Tuesday", () => {
    const beforeMidnight = at("2026-06-01T14:59:58Z"); // 2026-06-01 23:59:58 JST
    const midnight = at("2026-06-01T15:00:00Z"); // 2026-06-02 00:00:00 JST
    const monday = { ...WHOLE_DAY, timezone: "Asia/Tokyo", days: ["mon"] as const };
    const tuesday = { ...WHOLE_DAY, timezone: "Asia/Tokyo", days: ["tue"] as const };
    expect(evaluatePeakWindow(monday, beforeMidnight, tokyoFacts).status).toBe("parked");
    expect(evaluatePeakWindow(monday, midnight, tokyoFacts)).toEqual({ status: "clear" });
    expect(evaluatePeakWindow(tuesday, beforeMidnight, tokyoFacts)).toEqual({ status: "clear" });
    expect(evaluatePeakWindow(tuesday, midnight, tokyoFacts).status).toBe("parked");
    // The UTC weekday is unchanged across this boundary, so a UTC read is wrong.
    expect(evaluatePeakWindow(monday, midnight, UTC_ZONE_FACTS).status).toBe("parked");
    expect(tokyo.counts.offsetSecondsAt).toBeGreaterThan(0);
  }, 30_000);

  test("Pacific/Honolulu is the westward complement of the same property", () => {
    const beforeMidnight = at("2026-06-02T09:59:58Z"); // 2026-06-01 23:59:58 HST
    const midnight = at("2026-06-02T10:00:00Z"); // 2026-06-02 00:00:00 HST
    const monday = { ...WHOLE_DAY, timezone: "Pacific/Honolulu", days: ["mon"] as const };
    const tuesday = { ...WHOLE_DAY, timezone: "Pacific/Honolulu", days: ["tue"] as const };
    expect(evaluatePeakWindow(monday, beforeMidnight, honoluluFacts).status).toBe("parked");
    expect(evaluatePeakWindow(monday, midnight, honoluluFacts)).toEqual({ status: "clear" });
    expect(evaluatePeakWindow(tuesday, beforeMidnight, honoluluFacts)).toEqual({ status: "clear" });
    expect(evaluatePeakWindow(tuesday, midnight, honoluluFacts).status).toBe("parked");
    expect(honolulu.counts.offsetSecondsAt).toBeGreaterThan(0);
  }, 30_000);
});

describe("TC-WDAY-006 both sites reach the same day verdict against a hand-declared oracle", () => {
  const tokyo = createCountingZonePort({ "Asia/Tokyo": TOKYO_STEPS });
  const tokyoFacts = bindZoneFacts("Asia/Tokyo", tokyo);
  const factsFor = (zone: string) =>
    zone === "UTC" ? UTC_FACTS : zone === "Asia/Tokyo" ? tokyoFacts : undefined;

  const rows: readonly {
    readonly label: string;
    readonly instant: string;
    readonly zone: string;
    readonly governed: string;
    readonly excluded: string;
  }[] = [
    {
      label: "covered Monday",
      instant: "2026-06-01T07:00:00Z",
      zone: "UTC",
      governed: "mon",
      excluded: "tue",
    },
    {
      label: "uncovered Saturday",
      instant: "2026-06-06T07:00:00Z",
      zone: "UTC",
      governed: "sat",
      excluded: "sun",
    },
    {
      label: "covered Sunday",
      instant: "2026-06-07T07:00:00Z",
      zone: "UTC",
      governed: "sun",
      excluded: "mon",
    },
    {
      label: "Tokyo pre-midnight Monday",
      instant: "2026-06-01T14:59:58Z",
      zone: "Asia/Tokyo",
      governed: "mon",
      excluded: "tue",
    },
    {
      label: "Tokyo post-midnight Tuesday",
      instant: "2026-06-01T15:00:00Z",
      zone: "Asia/Tokyo",
      governed: "tue",
      excluded: "mon",
    },
  ];

  test("each site matches the fixture's declared weekday, so a shared bug fails", () => {
    for (const row of rows) {
      const nowMs = at(row.instant);
      const facts = factsFor(row.zone);
      expect([row.label, facts !== undefined]).toEqual([row.label, true]);
      if (facts === undefined) continue;
      const window = {
        timezone: row.zone,
        startSecondsOfDay: 0,
        endSecondsOfDay: 86399,
        bufferSeconds: 0,
      };
      const governed = evaluatePeakWindow({ ...window, days: [row.governed] }, nowMs, facts);
      const excluded = evaluatePeakWindow({ ...window, days: [row.excluded] }, nowMs, facts);
      expect([row.label, governed.status]).toEqual([row.label, "parked"]);
      expect([row.label, excluded.status]).toEqual([row.label, "clear"]);

      const profileGoverned = peakWindowOpenAt(
        rulesOf([profileWindow({ timezone: row.zone, days: [row.governed] })]),
        nowMs,
        factsFor,
      );
      const profileExcluded = peakWindowOpenAt(
        rulesOf([profileWindow({ timezone: row.zone, days: [row.excluded] })]),
        nowMs,
        factsFor,
      );
      expect([row.label, profileGoverned.open]).toEqual([row.label, true]);
      expect([row.label, profileExcluded.open]).toEqual([row.label, false]);
    }
  }, 30_000);

  test("a divergent time-of-day interval still yields the same day verdict", () => {
    const nowMs = at("2026-06-01T10:30:00Z"); // Monday, after the narrow provider end
    const narrow = {
      timezone: "UTC",
      startSecondsOfDay: 21600,
      endSecondsOfDay: 36000,
      bufferSeconds: 0,
      days: ["mon"] as const,
    };
    expect(evaluatePeakWindow(narrow, nowMs, UTC_FACTS)).toEqual({ status: "clear" });
    const profile = rulesOf([
      profileWindow({
        startSecondsOfDay: 21600,
        endSecondsOfDay: 36000,
        bufferAfterSeconds: 7200,
        days: ["mon"],
      }),
    ]);
    const open = peakWindowOpenAt(profile, nowMs, factsFor);
    expect(open.open).toBe(true);
    // Both sites agree the day is governed; only the time-of-day verdict differs.
    expect(evaluatePeakWindow({ ...narrow, endSecondsOfDay: 43200 }, nowMs, UTC_FACTS).status).toBe(
      "parked",
    );
  }, 30_000);
});

describe("TC-WDAY-007 a non-governed window is skipped, and a same-hours pair still opens", () => {
  const saturday = at("2026-06-06T07:00:00Z");
  const monday = at("2026-06-01T07:00:00Z");
  const weekdayWindow = profileWindow({
    startSecondsOfDay: 21600,
    endSecondsOfDay: 36000,
    days: [...WEEKDAYS],
  });
  const weekendWindow = profileWindow({
    startSecondsOfDay: 21600,
    endSecondsOfDay: 36000,
    days: [...WEEKEND],
  });

  test("a single weekday window is not open on Saturday and clear on the provider rail", () => {
    expect(
      evaluatePeakWindow(
        {
          timezone: "UTC",
          startSecondsOfDay: 21600,
          endSecondsOfDay: 36000,
          bufferSeconds: 0,
          days: [...WEEKDAYS],
        },
        saturday,
      ),
    ).toEqual({ status: "clear" });
    expect(peakWindowOpenAt(rulesOf([weekdayWindow]), saturday)).toEqual({
      open: false,
      windowEnd: "",
    });
  }, 30_000);

  test("the weekday-then-weekend pair opens on Saturday from window 1", () => {
    const open = peakWindowOpenAt(rulesOf([weekdayWindow, weekendWindow]), saturday);
    expect(open.open).toBe(true);
    expect(open.windowEnd).toBe(new Date(at("2026-06-06T10:00:00Z")).toISOString());
  }, 30_000);

  test("the reversed pair opens on Saturday from window 0", () => {
    const open = peakWindowOpenAt(rulesOf([weekendWindow, weekdayWindow]), saturday);
    expect(open.open).toBe(true);
    expect(open.windowEnd).toBe(new Date(at("2026-06-06T10:00:00Z")).toISOString());
  }, 30_000);

  test("the same pair opens on Monday from window 0, so the case is not vacuous", () => {
    const open = peakWindowOpenAt(rulesOf([weekdayWindow, weekendWindow]), monday);
    expect(open.open).toBe(true);
    expect(open.windowEnd).toBe(new Date(at("2026-06-01T10:00:00Z")).toISOString());
  }, 30_000);
});

describe("TC-WDAY-009 the day gate precedes the open test", () => {
  const zone = "Europe/Berlin";
  const port = createCountingZonePort({ "Europe/Berlin": BERLIN_STEPS });
  const facts = bindZoneFacts(zone, port);
  const window = {
    timezone: zone,
    startSecondsOfDay: 21600,
    endSecondsOfDay: 36000,
    bufferSeconds: 0,
    days: [...WEEKDAYS],
  };
  const governed = at("2026-06-01T05:00:00Z"); // 07:00 Berlin, Monday
  const nonGoverned = at("2026-06-06T05:00:00Z"); // 07:00 Berlin, Saturday

  test("a non-governed instant spends at most the reading and no transition lookup", () => {
    port.reset();
    expect(evaluatePeakWindow(window, nonGoverned, facts)).toEqual({ status: "clear" });
    expect([1, 2]).toContain(port.counts.offsetSecondsAt);
    expect(port.counts.nextTransitionAtOrAfter).toBe(0);
  }, 30_000);

  test("a governed instant runs one expiry derivation inside its own budget", () => {
    port.reset();
    const result = evaluatePeakWindow(window, governed, facts);
    expect(result.status).toBe("parked");
    const evaluationTransitions = port.counts.nextTransitionAtOrAfter;
    port.reset();
    peakWindowEndInstantMs(governed, facts, { endSecondsOfDay: 36000, bufferAfterSeconds: 0 });
    expect(port.counts.offsetSecondsAt).toBeLessThanOrEqual(3);
    expect(port.counts.nextTransitionAtOrAfter).toBeLessThanOrEqual(3);
    // The evaluation performed one derivation call, not two.
    expect(evaluationTransitions).toBe(port.counts.nextTransitionAtOrAfter);
  }, 30_000);

  test("peakWindowOpenAt on a non-governed instant spends no transition lookup", () => {
    port.reset();
    const rules = rulesOf([
      profileWindow({
        timezone: zone,
        startSecondsOfDay: 21600,
        endSecondsOfDay: 36000,
        days: [...WEEKDAYS],
      }),
    ]);
    const result = peakWindowOpenAt(rules, nonGoverned, () => facts);
    expect(result).toEqual({ open: false, windowEnd: "" });
    expect([1, 2]).toContain(port.counts.offsetSecondsAt);
    expect(port.counts.nextTransitionAtOrAfter).toBe(0);
  }, 30_000);
});

describe("TC-WDAY-010 the 1970-01-01 Thursday anchor and the weekday index", () => {
  const table: readonly (readonly [string, string, string])[] = [
    ["1970-01-01T12:00:00Z", "thu", "fri"],
    ["1970-01-02T12:00:00Z", "fri", "sat"],
    ["1970-01-03T12:00:00Z", "sat", "sun"],
    ["1970-01-04T12:00:00Z", "sun", "mon"],
    ["1970-01-05T12:00:00Z", "mon", "tue"],
    ["1970-01-06T12:00:00Z", "tue", "wed"],
    ["1970-01-07T12:00:00Z", "wed", "thu"],
  ];

  test("all seven residues park on their declared weekday and clear on another", () => {
    for (const [instant, token, other] of table) {
      const nowMs = at(instant);
      expect([instant, evaluatePeakWindow({ ...WHOLE_DAY, days: [token] }, nowMs).status]).toEqual([
        instant,
        "parked",
      ]);
      expect([instant, evaluatePeakWindow({ ...WHOLE_DAY, days: [other] }, nowMs)]).toEqual([
        instant,
        { status: "clear" },
      ]);
    }
  }, 30_000);

  test("a recent date and a negative day number resolve through the same formula", () => {
    expect(
      evaluatePeakWindow({ ...WHOLE_DAY, days: ["mon"] }, at("2026-06-01T12:00:00Z")).status,
    ).toBe("parked");
    expect(
      evaluatePeakWindow({ ...WHOLE_DAY, days: ["mon"] }, at("1969-12-29T12:00:00Z")).status,
    ).toBe("parked");
  }, 30_000);

  test("the half-open end cap leaves 23:59:59 outside every declarable window", () => {
    const monday = { ...WHOLE_DAY, days: ["mon"] as const };
    expect(evaluatePeakWindow(monday, at("2026-06-01T23:59:59Z"))).toEqual({ status: "clear" });
    expect(evaluatePeakWindow(monday, at("2026-06-01T23:59:58Z")).status).toBe("parked");
  }, 30_000);
});

describe("TC-WDAY-032 a day-qualified park keeps the delivered interval and identity", () => {
  const window = {
    timezone: "UTC",
    startSecondsOfDay: 21600,
    endSecondsOfDay: 36000,
    bufferSeconds: 7200,
    days: [...WEEKDAYS],
  };

  test("the half-open interval, named expiry and identity are unchanged", () => {
    const monday = at("2026-06-01T00:00:00Z");
    expect(evaluatePeakWindow(window, monday + (3 * 3600 + 59 * 60 + 59) * 1000)).toEqual({
      status: "clear",
    });
    const start = evaluatePeakWindow(window, monday + 4 * 3600 * 1000);
    expect(start.status).toBe("parked");
    if (start.status === "parked") {
      expect(start.waitSeconds).toBe(21600);
      expect(start.expiresAtMs).toBe(monday + 10 * 3600 * 1000);
      expect(start.kind).toBe("peak-window");
      expect(start.announcementCode).toBe("provider.peak.parked");
    }
    const nearEnd = evaluatePeakWindow(window, monday + (9 * 3600 + 59 * 60 + 59) * 1000);
    if (nearEnd.status === "parked") expect(nearEnd.waitSeconds).toBe(1);
    expect(evaluatePeakWindow(window, monday + 10 * 3600 * 1000)).toEqual({ status: "clear" });
  }, 30_000);

  test("a buffer crossing midnight still clamps to the day boundary", () => {
    const crossing = {
      timezone: "UTC",
      startSecondsOfDay: 3600,
      endSecondsOfDay: 7200,
      bufferSeconds: 7200,
      days: ["mon"] as const,
    };
    const result = evaluatePeakWindow(crossing, at("2026-06-01T00:30:00Z"));
    expect(result.status).toBe("parked");
    if (result.status === "parked") {
      expect(result.waitSeconds).toBe(5400);
      expect(result.expiresAtMs).toBe(at("2026-06-01T02:00:00Z"));
    }
  }, 30_000);

  test("the single peak cause survives a shorter quota park", () => {
    const monday = at("2026-06-01T06:00:00Z");
    const peak = evaluatePeakWindow(window, monday);
    if (peak.status !== "parked") throw new Error("expected a peak park");
    const quota = {
      status: "parked" as const,
      kind: "quota-exhausted" as const,
      waitSeconds: 300,
      expiresAtMs: monday + 300_000,
      announcementCode: "provider.quota.parked" as const,
      evidence: { conditionKinds: ["quota-exhausted" as const], waitSeconds: 300 },
    };
    const combined = combineProviderConditions([peak, quota]);
    expect(combined.status).toBe("parked");
    if (combined.status === "parked") expect(combined.cause).toBe("peak-window");
  }, 30_000);
});

describe("TC-WDAY-031 a day-less adopter configuration validates and parks every day", () => {
  const ROOT = process.cwd();
  const document = () =>
    parseYaml(
      readFileSync(join(ROOT, "tests/fixtures/provider/config/adopter-dayless.yaml"), "utf8"),
    );

  test("the configuration validates and absence is preserved end to end", () => {
    const providers = parseAndValidateProviderConfiguration(document());
    expect(providers.ok).toBe(true);
    if (!providers.ok) return;
    const providerWindow = providers.config.entries["zai-coding-plan"]?.peak;
    expect(providerWindow).toBeDefined();
    expect(Object.hasOwn(providerWindow ?? {}, "days")).toBe(false);

    const profiles = parseAndValidateProfileConfiguration(document(), providers.config);
    expect(profiles.ok).toBe(true);
    if (!profiles.ok) return;
    const rules = profiles.config.profiles.delivery?.peakWindows;
    expect(rules).toBeDefined();
    if (rules === undefined) return;
    expect(Object.hasOwn(rules.windows[0] ?? {}, "days")).toBe(false);
    expect(rules.graceSecondsMax).toBe(300);

    for (let offset = 0; offset < 7; offset += 1) {
      const nowMs = Date.UTC(2026, 5, 1 + offset, 7, 0, 0);
      if (providerWindow !== undefined) {
        expect([offset, evaluatePeakWindow(providerWindow, nowMs).status]).toEqual([
          offset,
          "parked",
        ]);
      }
      expect([offset, peakWindowOpenAt(rules, nowMs).open]).toEqual([offset, true]);
    }
  }, 30_000);
});

describe("TC-WDAY-031 layered resolution over the shipped defaults (F-1)", () => {
  // The defaults layer is the base of every resolution. A shipped day set
  // would be inherited by an adopter document that overrides only the shipped
  // window's hours, silently turning a day-less declaration weekday-only.
  const origin = { layer: "repository-committed" as const, file: ".jaiship/config.yaml", line: 1 };
  const originsOf = (
    value: unknown,
    prefix = "",
    out: Record<string, typeof origin> = {},
  ): Record<string, typeof origin> => {
    if (prefix) out[prefix] = origin;
    if (Array.isArray(value))
      value.forEach((child, index) => {
        originsOf(child, `${prefix}[${index}]`, out);
      });
    else if (value !== null && typeof value === "object")
      for (const [key, child] of Object.entries(value))
        originsOf(child, prefix ? `${prefix}.${key}` : key, out);
    return out;
  };
  const resolveOverlay = (peak: Record<string, unknown>) => {
    const values = { provider: { entries: { "zai-coding-plan": { peak } } } };
    const resolved = resolveConfig({
      sources: [
        {
          layer: "repository-committed",
          values: values as never,
          origins: originsOf(values) as never,
        },
      ],
    });
    if (!resolved.ok)
      throw new Error(`overlay resolution failed: ${JSON.stringify(resolved.error)}`);
    const parsed = parseAndValidateProviderConfiguration(resolved.value.values);
    if (!parsed.ok) throw new Error(`overlay did not parse: ${parsed.error.detail}`);
    const resolvedPeak = parsed.config.entries["zai-coding-plan"]?.peak;
    if (resolvedPeak === undefined) throw new Error("the resolved peak window is missing");
    return { resolved: resolved.value, peak: resolvedPeak };
  };
  const saturdayAt2 = Date.UTC(2026, 5, 6, 2, 0, 0);
  const mondayAt7 = Date.UTC(2026, 5, 1, 7, 0, 0);

  test("an hours-only overlay resolves day-less and parks on a Saturday", () => {
    const { resolved, peak } = resolveOverlay({
      timezone: "UTC",
      startSecondsOfDay: 0,
      endSecondsOfDay: 86399,
      bufferSeconds: 0,
    });
    expect(peak).toEqual({
      timezone: "UTC",
      startSecondsOfDay: 0,
      endSecondsOfDay: 86399,
      bufferSeconds: 0,
    });
    expect(Object.hasOwn(peak, "days")).toBe(false);
    expect(
      Object.keys(resolved.origins).filter(
        (path) =>
          path.startsWith("provider.entries.") &&
          (path.endsWith(".days") || path.includes(".days[")),
      ),
    ).toEqual([]);
    expect(evaluatePeakWindow(peak, saturdayAt2).status).toBe("parked");
  }, 30_000);

  test("the declared-days control resolves weekday-only, so the overlay is not ignored", () => {
    const { peak } = resolveOverlay({
      timezone: "UTC",
      startSecondsOfDay: 0,
      endSecondsOfDay: 86399,
      bufferSeconds: 0,
      days: ["mon", "tue", "wed", "thu", "fri"],
    });
    expect(peak.days).toEqual(["mon", "tue", "wed", "thu", "fri"]);
    expect(evaluatePeakWindow(peak, saturdayAt2).status).toBe("clear");
    expect(evaluatePeakWindow(peak, mondayAt7).status).toBe("parked");
  }, 30_000);
});

describe("TC-WDAY-001 a governed weekday inside the interval parks with the named expiry", () => {
  test("the weekday park carries the interval, identity and canonical evidence", () => {
    const window = {
      timezone: "UTC",
      startSecondsOfDay: 21600,
      endSecondsOfDay: 36000,
      bufferSeconds: 0,
      days: [...WEEKDAYS],
    };
    const monday = Date.UTC(2026, 5, 1, 7, 0, 0);
    const first = evaluatePeakWindow(window, monday);
    expect(first.status).toBe("parked");
    if (first.status !== "parked") return;
    expect(first.kind).toBe("peak-window");
    expect(first.announcementCode).toBe("provider.peak.parked");
    expect(first.expiresAtMs).toBe(Date.UTC(2026, 5, 1, 10, 0, 0));
    expect(first.evidence.days).toEqual([...WEEKDAYS]);
    expect(JSON.stringify(evaluatePeakWindow(window, monday))).toBe(JSON.stringify(first));
  }, 30_000);
});

describe("TC-WDAY-003 a day-less window parks on all seven civil weekdays", () => {
  test("all seven weekdays park and the input object is not mutated", () => {
    const window = {
      timezone: "UTC",
      startSecondsOfDay: 21600,
      endSecondsOfDay: 36000,
      bufferSeconds: 0,
    };
    for (let offset = 0; offset < 7; offset += 1) {
      const result = evaluatePeakWindow(window, Date.UTC(2026, 5, 1 + offset, 7, 0, 0));
      expect([offset, result.status]).toEqual([offset, "parked"]);
      if (result.status === "parked") {
        expect(result.evidence.days).toEqual(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);
      }
    }
    expect(Object.hasOwn(window, "days")).toBe(false);
  }, 30_000);
});

describe("TC-WDAY-004 a non-canonical declared day order renders canonically", () => {
  test("evidence is mon..sun order regardless of declaration order", () => {
    const window = {
      timezone: "UTC",
      startSecondsOfDay: 21600,
      endSecondsOfDay: 36000,
      bufferSeconds: 0,
      days: ["fri", "mon", "wed"],
    };
    const monday = Date.UTC(2026, 5, 1, 7, 0, 0);
    const result = evaluatePeakWindow(window, monday);
    expect(result.status).toBe("parked");
    if (result.status !== "parked") return;
    expect(result.evidence.days).toEqual(["mon", "wed", "fri"]);
    const single = evaluatePeakWindow({ ...window, days: ["thu"] }, Date.UTC(2026, 5, 4, 7, 0, 0));
    if (single.status === "parked") expect(single.evidence.days).toEqual(["thu"]);
    const canonical = evaluatePeakWindow({ ...window, days: ["mon", "wed", "fri"] }, monday);
    if (canonical.status === "parked")
      expect(canonical.evidence.days).toEqual(["mon", "wed", "fri"]);
    const runs = [evaluatePeakWindow(window, monday), evaluatePeakWindow(window, monday)];
    expect(JSON.stringify(runs[0])).toBe(JSON.stringify(runs[1]));
  }, 30_000);
});

describe("TC-WDAY-008 identical verdicts in separate processes under different host zones", () => {
  const ROOT = process.cwd();
  const PROBE = join(ROOT, "tests/fixtures/provider/peak-days/host-zone-probe.ts");
  const INSTANT = Date.UTC(2026, 5, 1, 7, 0, 0);
  const FACTS = { offsetSecondsAt: () => 32_400, nextTransitionAtOrAfter: () => undefined };
  const WINDOW = {
    timezone: "Asia/Tokyo",
    startSecondsOfDay: 0,
    endSecondsOfDay: 86_399,
    bufferSeconds: 0,
    days: ["mon", "tue", "wed", "thu", "fri"],
  };
  const RULES: ProviderProfilePeakRules = {
    windows: [
      {
        timezone: "Asia/Tokyo",
        startSecondsOfDay: 0,
        endSecondsOfDay: 86_399,
        multiplier: 1,
        bufferBeforeSeconds: 0,
        bufferAfterSeconds: 0,
        days: ["mon", "tue", "wed", "thu", "fri"],
      },
    ],
    graceSecondsDefault: 120,
    graceSecondsMax: 0,
  };
  const expected = `${JSON.stringify({
    provider: evaluatePeakWindow(WINDOW, INSTANT, FACTS),
    lane: peakWindowOpenAt(RULES, INSTANT, () => FACTS),
  })}\n`;
  const spawn = (env: Record<string, string>) =>
    Bun.spawnSync({
      cmd: [process.execPath, PROBE],
      env,
      cwd: ROOT,
      stdout: "pipe",
      stderr: "pipe",
      timeout: 30_000,
    });

  test("two literal environments print byte-identical output equal to the in-process verdict", () => {
    const guard = spyOn(globalThis, "fetch");
    try {
      const first = spawn({
        PATH: "/usr/local/bin:/usr/bin:/bin",
        TZ: "UTC",
        LANG: "C",
        LC_ALL: "C",
      });
      const second = spawn({
        PATH: "/usr/local/bin:/usr/bin:/bin",
        TZ: "Pacific/Kiritimati",
        LANG: "de_DE.UTF-8",
        LC_ALL: "tr_TR.UTF-8",
      });
      expect(first.exitCode).toBe(0);
      expect(second.exitCode).toBe(0);
      expect(first.stdout.toString()).toBe(second.stdout.toString());
      expect(first.stdout.toString()).toBe(expected);
      expect(guard).not.toHaveBeenCalled();
    } finally {
      guard.mockRestore();
    }
  }, 30_000);
});
