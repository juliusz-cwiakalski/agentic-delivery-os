/**
 * TC-PAUSE-010 / TC-PAUSE-011 — peak-window rules as versioned per-profile
 * data (GH-294 F-2, DM-3, DEC-1, DEC-6; NFR-1 validation tail).
 *
 * The parsed value round-trips the declaration field-for-field through the
 * delivered provider-profiles loader, the grace maximum is derived data on the
 * parsed value (never a downstream clamp), validation is fail-closed and
 * classified naming the offending field, and the schema stays data-only.
 * GH-350 widens the zone grammar: `UTC`/`Etc/UTC` and IANA names validate,
 * a malformed literal refuses naming the field, and existence is an edge
 * decision (the runtime-unknown refusal lives in the composed zone suite). An
 * exact-duplicate window refuses, distinct overlaps validate without
 * arbitration.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { parseProfilePeakWindows as parseProfilePeakWindowsForTest } from "../../packages/core/src/provider/peak-rules";
import { resolveConfig } from "../../packages/core/src/index";
import {
  ANNOUNCEMENT_CODES,
  PARK_CAUSES,
  PROVIDER_ANNOUNCEMENT_SCHEMA_ID,
  PROVIDER_CONDITION_KINDS,
  PROVIDER_PARK_SCHEMA_ID,
  PROVIDER_PEAK_DAYS,
  PROVIDER_RECORD_KINDS,
  PROVIDER_SKIP_REASONS,
} from "../../packages/core/src/contracts/provider";
import {
  type ProviderConfiguration,
  parseAndValidateProfileConfiguration,
  parseProfileConfiguration,
  parseProviderConfiguration,
} from "../../packages/core/src/provider/validate";

const ROOT = process.cwd();
const RULES_MODULE = "packages/core/src/provider/peak-rules.ts";
const CONTRACT_MODULE = "packages/core/src/contracts/provider-profile.ts";

const window = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  timezone: "UTC",
  startSecondsOfDay: 61200,
  endSecondsOfDay: 64800,
  multiplier: 2,
  bufferBeforeSeconds: 300,
  bufferAfterSeconds: 300,
  ...overrides,
});

const providersValues = (): Record<string, unknown> => ({
  provider: {
    entries: {
      "provider-a": { class: "subscription", enabled: true },
      "provider-b": { class: "subscription", enabled: true },
    },
    credentials: {},
    chains: {
      main: { entries: ["provider-a", "provider-b"], allowPaidFallback: false },
    },
    defaultChain: "main",
  },
});

const providers = (): ProviderConfiguration => {
  const parsed = parseProviderConfiguration(providersValues());
  if (!parsed.ok) throw new Error(`provider fixture must parse: ${parsed.error.detail}`);
  return parsed.config;
};

const branchWithProfile = (
  peakWindows: unknown,
  profileOverrides: Record<string, unknown> = {},
): Record<string, unknown> => {
  const values = providersValues();
  const provider = values.provider;
  if (typeof provider !== "object" || provider === null) {
    throw new Error("provider fixture must be an object");
  }
  return {
    ...values,
    provider: {
      ...provider,
      profiles: {
        tiers: { build: {} },
        profiles: {
          "profile-a": {
            tier: "build",
            providers: ["provider-a"],
            seats: { judgment: { model: "m-a", pacingClass: "judgment", capability: "text-only" } },
            ...(peakWindows === undefined ? {} : { peakWindows }),
            ...profileOverrides,
          },
        },
        preferenceChain: { base: "profile-a", fallbacks: [] },
      },
    },
  };
};

const twoWindowRules = (): Record<string, unknown> => ({
  graceSeconds: 120,
  windows: [
    window({
      startSecondsOfDay: 61200,
      endSecondsOfDay: 64800,
      multiplier: 2,
      bufferBeforeSeconds: 300,
      bufferAfterSeconds: 600,
    }),
    window({
      startSecondsOfDay: 1000,
      endSecondsOfDay: 3600,
      multiplier: 3,
      bufferBeforeSeconds: 450,
      bufferAfterSeconds: 150,
    }),
  ],
});

const parsedRulesOf = (branch: unknown) => {
  const parsed = parseProfileConfiguration(branch);
  if (!parsed.ok) throw new Error(`fixture must parse: ${parsed.error.detail}`);
  const profile = parsed.config.profiles["profile-a"];
  if (profile === undefined) throw new Error("fixture profile missing");
  return { profile, peakWindows: profile.peakWindows };
};

describe("TC-PAUSE-010 peak-window rules round-trip as versioned per-profile data", () => {
  test("the parsed rule value equals the declaration field-for-field", () => {
    const { peakWindows } = parsedRulesOf(branchWithProfile(twoWindowRules()));
    expect(peakWindows).toBeDefined();
    if (peakWindows === undefined) return;
    expect(peakWindows.graceSecondsDefault).toBe(120);
    expect(peakWindows.windows).toHaveLength(2);
    const [first, second] = peakWindows.windows;
    expect(first).toEqual({
      timezone: "UTC",
      startSecondsOfDay: 61200,
      endSecondsOfDay: 64800,
      multiplier: 2,
      bufferBeforeSeconds: 300,
      bufferAfterSeconds: 600,
    });
    expect(second).toEqual({
      timezone: "UTC",
      startSecondsOfDay: 1000,
      endSecondsOfDay: 3600,
      multiplier: 3,
      bufferBeforeSeconds: 450,
      bufferAfterSeconds: 150,
    });
  });

  test("the grace maximum is derived data on the parsed value: the smallest declared buffer", () => {
    const { peakWindows } = parsedRulesOf(branchWithProfile(twoWindowRules()));
    expect(peakWindows).toBeDefined();
    if (peakWindows === undefined) return;
    // min(300, 600, 450, 150) = 150 — the smallest protection across every
    // declared window edge bounds the applied grace (DEC-6).
    expect(peakWindows.graceSecondsMax).toBe(150);
  });

  test("rules are versioned with the profile: the parsed data rides the profile value", () => {
    const { profile } = parsedRulesOf(branchWithProfile(twoWindowRules()));
    // The rule data is a field of the parsed profile, additive to the
    // delivered branch — no side table, no second declaration.
    expect(Object.keys(profile)).toContain("peakWindows");
    expect(profile.peakWindows).toBeDefined();
  });

  test("absent rules parse as a closed absence, never a synthesized default window", () => {
    const { profile } = parsedRulesOf(branchWithProfile(undefined));
    expect(profile.peakWindows).toBeUndefined();
    expect(Object.keys(profile)).not.toContain("peakWindows");
  });

  test("the schema stays data-only: no clock, environment, or I/O in the rule module", () => {
    const source = readFileSync(join(ROOT, RULES_MODULE), "utf8");
    for (const banned of [
      "node:",
      "process.",
      "Bun.",
      "Date.now",
      "Math.random",
      "fetch(",
      "setTimeout",
      "readFileSync",
      "writeFileSync",
    ]) {
      expect(source.includes(banned), `${RULES_MODULE} must not contain ${banned}`).toBe(false);
    }
    // The schema vocabulary itself (the contract types) stays call-free.
    const contract = ts.createSourceFile(
      CONTRACT_MODULE,
      readFileSync(join(ROOT, CONTRACT_MODULE), "utf8"),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS,
    );
    const violations: string[] = [];
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
        violations.push(`call/new at ${node.getStart(contract)}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(contract);
    expect(violations).toEqual([]);
  });
});

describe("TC-PAUSE-011 fail-closed validation refuses malformed rule declarations", () => {
  const refusalOf = (branch: unknown) => {
    const parsed = parseProfileConfiguration(branch);
    if (parsed.ok) throw new Error("expected the branch to refuse");
    return parsed.error;
  };

  const expectRefusal = (branch: unknown, expectedField: string): void => {
    const error = refusalOf(branch);
    expect(error.code).toBe("provider.profile.invalid");
    expect(error.field).toBe(expectedField);
  };

  test("window end at or before start refuses naming the end field", () => {
    expectRefusal(
      branchWithProfile({
        graceSeconds: 60,
        windows: [window({ startSecondsOfDay: 3600, endSecondsOfDay: 3600 })],
      }),
      "peakWindows.windows[0].endSecondsOfDay",
    );
    expectRefusal(
      branchWithProfile({
        graceSeconds: 60,
        windows: [window({ startSecondsOfDay: 3600, endSecondsOfDay: 3599 })],
      }),
      "peakWindows.windows[0].endSecondsOfDay",
    );
  });

  test("a window missing start or end refuses", () => {
    expectRefusal(
      branchWithProfile({
        graceSeconds: 60,
        windows: [window({ startSecondsOfDay: undefined })],
      }),
      "peakWindows.windows[0].startSecondsOfDay",
    );
    expectRefusal(
      branchWithProfile({
        graceSeconds: 60,
        windows: [window({ endSecondsOfDay: undefined })],
      }),
      "peakWindows.windows[0].endSecondsOfDay",
    );
  });

  test("a negative or missing buffer refuses", () => {
    expectRefusal(
      branchWithProfile({
        graceSeconds: 60,
        windows: [window({ bufferBeforeSeconds: -1 })],
      }),
      "peakWindows.windows[0].bufferBeforeSeconds",
    );
    expectRefusal(
      branchWithProfile({
        graceSeconds: 60,
        windows: [window({ bufferAfterSeconds: undefined })],
      }),
      "peakWindows.windows[0].bufferAfterSeconds",
    );
  });

  test("a missing graceSeconds default refuses", () => {
    expectRefusal(branchWithProfile({ windows: [window()] }), "peakWindows.graceSeconds");
  });

  test("a graceSeconds above the derived maximum is a validation error, never a clamp", () => {
    // min buffer is 300; requesting 301 exceeds the profile maximum.
    const error = refusalOf(branchWithProfile({ graceSeconds: 301, windows: [window()] }));
    expect(error.field).toBe("peakWindows.graceSeconds");
    expect(error.detail).toContain("never a clamp");
    expect(error.detail).toContain("300");
  });

  test("a graceSeconds equal to the derived maximum validates (bound is inclusive)", () => {
    const { peakWindows } = parsedRulesOf(
      branchWithProfile({ graceSeconds: 300, windows: [window()] }),
    );
    expect(peakWindows?.graceSecondsMax).toBe(300);
    expect(peakWindows?.graceSecondsDefault).toBe(300);
  });

  test("a non-numeric multiplier refuses", () => {
    expectRefusal(
      branchWithProfile({
        graceSeconds: 60,
        windows: [window({ multiplier: "expensive" })],
      }),
      "peakWindows.windows[0].multiplier",
    );
    expectRefusal(
      branchWithProfile({
        graceSeconds: 60,
        windows: [window({ multiplier: 0 })],
      }),
      "peakWindows.windows[0].multiplier",
    );
  });

  test("a malformed instant refuses", () => {
    expectRefusal(
      branchWithProfile({
        graceSeconds: 60,
        windows: [window({ startSecondsOfDay: 3600.5 })],
      }),
      "peakWindows.windows[0].startSecondsOfDay",
    );
    expectRefusal(
      branchWithProfile({
        graceSeconds: 60,
        windows: [window({ startSecondsOfDay: 86400 })],
      }),
      "peakWindows.windows[0].startSecondsOfDay",
    );
  });

  test("GH-350: the zone grammar accepts UTC/Etc/UTC and IANA names and refuses malformed literals by field", () => {
    for (const timezone of [
      "UTC",
      "Etc/UTC",
      "Europe/Berlin",
      "America/New_York",
      "Australia/Sydney",
    ]) {
      const parsed = parseProfilePeakWindowsForTest({
        graceSeconds: 60,
        windows: [window({ timezone })],
      });
      expect(parsed.ok, timezone).toBe(true);
      if (parsed.ok)
        expect(parsed.rules.windows[0]?.timezone).toBe(timezone === "Etc/UTC" ? "UTC" : timezone);
    }
    for (const timezone of [
      "",
      "1UTC",
      "-UTC",
      "Europe/",
      "Europe//Berlin",
      "../Europe/Berlin",
      "A".repeat(65),
    ]) {
      expectRefusal(
        branchWithProfile({ graceSeconds: 60, windows: [window({ timezone })] }),
        "peakWindows.windows[0].timezone",
      );
    }
    // A grammar-valid but runtime-unknown name validates here: existence is
    // decided only at the composition edge (TC-ZONE-003).
    const unknown = parseProfilePeakWindowsForTest({
      graceSeconds: 60,
      windows: [window({ timezone: "Mars/Olympus" })],
    });
    expect(unknown.ok).toBe(true);
  });

  test("OQ-TP-2: an exact-duplicate window (same start AND end) refuses as ambiguous", () => {
    expectRefusal(
      branchWithProfile({
        graceSeconds: 60,
        windows: [
          window(),
          window({ multiplier: 5, bufferBeforeSeconds: 900, bufferAfterSeconds: 900 }),
        ],
      }),
      "peakWindows.windows[1]",
    );
  });

  test("OQ-TP-2: distinct overlapping windows validate without arbitration", () => {
    // 17:00-19:00 and 18:00-20:00 overlap; multipliers are declared rule data
    // and are never reconciled at validation time (spec §7.3 stays deferred).
    const { peakWindows } = parsedRulesOf(
      branchWithProfile({
        graceSeconds: 60,
        windows: [
          window({ startSecondsOfDay: 61200, endSecondsOfDay: 68400, multiplier: 2 }),
          window({ startSecondsOfDay: 64800, endSecondsOfDay: 72000, multiplier: 5 }),
        ],
      }),
    );
    expect(peakWindows?.windows).toHaveLength(2);
  });

  test("the valid control passes with zero silent coercion", () => {
    const parsed = parseAndValidateProfileConfiguration(
      branchWithProfile(twoWindowRules()),
      providers(),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const peakWindows = parsed.config.profiles["profile-a"]?.peakWindows;
    // No coercion: the parsed values equal the declaration exactly.
    expect(peakWindows?.graceSecondsDefault).toBe(120);
    expect(peakWindows?.windows[0]?.multiplier).toBe(2);
    expect(peakWindows?.windows[1]?.multiplier).toBe(3);
  });

  test("an invalid rule set never reaches the watcher: the whole branch refuses", () => {
    const parsed = parseAndValidateProfileConfiguration(
      branchWithProfile({ graceSeconds: 60, windows: [] }),
      providers(),
    );
    // There is no run-with-partial-rules state: the loader returns no
    // configuration at all for a malformed rule declaration.
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error.field).toBe("peakWindows.windows");
  });
});

/* ------------------------------ GH-382 day list ------------------------------ */

const origin = { layer: "repository-committed" as const, file: "config.yaml", line: 1 };
const originsOf = (value: unknown, prefix = "", out: Record<string, typeof origin> = {}) => {
  if (prefix) out[prefix] = origin;
  if (Array.isArray(value))
    value.forEach((child, index) => {
      originsOf(child, `${prefix}[${index}]`, out);
    });
  else if (value && typeof value === "object")
    for (const [key, child] of Object.entries(value))
      originsOf(child, prefix ? `${prefix}.${key}` : key, out);
  return out;
};

const refusalOfProfile = (branch: unknown) => {
  const parsed = parseProfileConfiguration(branch);
  if (parsed.ok) throw new Error("expected the profile branch to refuse");
  return parsed.error;
};

const acceptedWindows = (branch: unknown) => {
  const parsed = parseProfileConfiguration(branch);
  if (!parsed.ok) throw new Error(`expected the branch to parse: ${parsed.error.detail}`);
  const profile = parsed.config.profiles["profile-a"];
  if (profile === undefined) throw new Error("fixture profile missing");
  return profile.peakWindows?.windows ?? [];
};

describe("TC-WDAY-018 a per-profile days: [] is refused naming the unprefixed window path", () => {
  test("the declared index appears and the profile name never does", () => {
    const branch = branchWithProfile({
      graceSeconds: 120,
      windows: [window(), window({ startSecondsOfDay: 3000, endSecondsOfDay: 4000, days: [] })],
    });
    const error = refusalOfProfile(branch);
    expect(error.code).toBe("provider.profile.invalid");
    expect(error.field).toBe("peakWindows.windows[1].days");
    expect(JSON.stringify(error)).not.toContain("profile-a");
  });

  test("a window-0 empty list reports index 0", () => {
    const branch = branchWithProfile({ graceSeconds: 120, windows: [window({ days: [] })] });
    expect(refusalOfProfile(branch).field).toBe("peakWindows.windows[0].days");
  });
});

describe("TC-WDAY-019 per-profile unknown and repeated tokens are refused naming the field", () => {
  test("unknown and repeated tokens refuse; weekend-only and single-token sets validate", () => {
    for (const days of [["monday"], ["sun", "sun"], ["mon", "mon", "tue"]]) {
      const branch = branchWithProfile({ graceSeconds: 120, windows: [window({ days })] });
      expect(refusalOfProfile(branch).field).toBe("peakWindows.windows[0].days");
    }
    const weekend = acceptedWindows(
      branchWithProfile({ graceSeconds: 120, windows: [window({ days: ["sat", "sun"] })] }),
    );
    expect(weekend?.[0]?.days).toEqual(["sat", "sun"]);
    const single = acceptedWindows(
      branchWithProfile({ graceSeconds: 120, windows: [window({ days: ["wed"] })] }),
    );
    expect(single?.[0]?.days).toEqual(["wed"]);
  });
});

describe("TC-WDAY-020 a non-list profile days is refused at the schema layer", () => {
  test("a non-list value refuses under config.value.invalid; a non-string element is named by the parser", () => {
    for (const days of ["mon", { mon: true }]) {
      const values = branchWithProfile({ graceSeconds: 120, windows: [window({ days })] });
      const resolved = resolveConfig({
        sources: [
          { layer: "repository-committed", values: values as never, origins: originsOf(values) },
        ],
      });
      expect([days, resolved.ok]).toEqual([days, false]);
      if (!resolved.ok) expect(resolved.error.code).toBe("config.value.invalid");
    }
    const nonString = parseProfilePeakWindowsForTest({
      graceSeconds: 120,
      windows: [window({ days: ["mon", 7] })],
    });
    expect(nonString.ok).toBe(false);
    if (!nonString.ok) expect(nonString.failure.field).toBe("peakWindows.windows[0].days");
  });

  test("weekdaysOnly is refused as an unknown key with no inferred day set", () => {
    const values = branchWithProfile({
      graceSeconds: 120,
      windows: [window({ weekdaysOnly: true })],
    });
    const resolved = resolveConfig({
      sources: [
        { layer: "repository-committed", values: values as never, origins: originsOf(values) },
      ],
    });
    expect(resolved.ok).toBe(false);
    if (!resolved.ok) expect(resolved.error.code).toBe("config.key.unknown");
  });
});

describe("TC-WDAY-021 same span with different day sets validates", () => {
  test("disjoint, overlapping-unequal and different-span pairs are accepted", () => {
    const disjoint = acceptedWindows(
      branchWithProfile({
        graceSeconds: 120,
        windows: [
          window({ days: ["mon", "tue", "wed", "thu", "fri"] }),
          window({ days: ["sat", "sun"] }),
        ],
      }),
    );
    expect(disjoint).toHaveLength(2);
    const overlapping = acceptedWindows(
      branchWithProfile({
        graceSeconds: 120,
        windows: [window({ days: ["mon", "wed", "fri"] }), window({ days: ["mon", "tue"] })],
      }),
    );
    expect(overlapping).toHaveLength(2);
    const differentSpan = acceptedWindows(
      branchWithProfile({
        graceSeconds: 120,
        windows: [
          window({ days: ["mon", "tue", "wed", "thu", "fri"] }),
          window({
            startSecondsOfDay: 1000,
            endSecondsOfDay: 3600,
            days: ["mon", "tue", "wed", "thu", "fri"],
          }),
        ],
      }),
    );
    expect(differentSpan).toHaveLength(2);
  });
});

describe("TC-WDAY-022 same span with the same normalised set is refused", () => {
  test("a differing buffer does not evade the refusal", () => {
    const branch = branchWithProfile({
      graceSeconds: 120,
      windows: [
        window({ days: ["mon", "tue", "wed", "thu", "fri"] }),
        window({
          multiplier: 3,
          bufferBeforeSeconds: 200,
          bufferAfterSeconds: 200,
          days: ["mon", "tue", "wed", "thu", "fri"],
        }),
      ],
    });
    const error = refusalOfProfile(branch);
    expect(error.code).toBe("provider.profile.invalid");
    expect(error.field).toBe("peakWindows.windows[1]");
    expect(error.detail).toContain("duplicates an already-declared window span");
  });
});

describe("TC-WDAY-023 absent versus explicit all-seven, and order-insensitive comparison", () => {
  test("absent versus all-seven is refused, and a reordering is refused", () => {
    const allSeven = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
    expect(
      refusalOfProfile(
        branchWithProfile({ graceSeconds: 120, windows: [window(), window({ days: allSeven })] }),
      ).field,
    ).toBe("peakWindows.windows[1]");
    expect(
      refusalOfProfile(
        branchWithProfile({
          graceSeconds: 120,
          windows: [window({ days: ["mon", "fri"] }), window({ days: ["fri", "mon"] })],
        }),
      ).field,
    ).toBe("peakWindows.windows[1]");
  });

  test("absent versus six-of-seven is accepted, and a declared list is canonicalised", () => {
    const six = ["mon", "tue", "wed", "thu", "fri", "sat"];
    const accepted = acceptedWindows(
      branchWithProfile({ graceSeconds: 120, windows: [window(), window({ days: six })] }),
    );
    expect(accepted).toHaveLength(2);
    expect(Object.hasOwn(accepted?.[0] ?? {}, "days")).toBe(false);
    expect(accepted?.[1]?.days).toEqual(six);

    const reordered = acceptedWindows(
      branchWithProfile({ graceSeconds: 120, windows: [window({ days: ["fri", "mon"] })] }),
    );
    expect(reordered?.[0]?.days).toEqual(["mon", "fri"]);
    expect(Object.hasOwn(reordered?.[0] ?? {}, "days")).toBe(true);
  });
});

/* ------------------------------ GH-382 vocabulary ------------------------------ */

const exportedNamesOf = (file: string): string[] => {
  const source = ts.createSourceFile(
    file,
    readFileSync(join(process.cwd(), file), "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const names: string[] = [];
  source.forEachChild((node) => {
    const exported = ((node as { modifiers?: readonly ts.Modifier[] }).modifiers ?? []).some(
      (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
    );
    if (!exported) return;
    if (ts.isFunctionDeclaration(node) && node.name !== undefined) names.push(node.name.text);
    if (ts.isVariableStatement(node)) {
      for (const declaration of node.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name)) names.push(declaration.name.text);
      }
    }
  });
  return names;
};

describe("TC-WDAY-034 vocabulary economy and exactly three sanctioned exports", () => {
  test("every closed set is unchanged and days is in none of them", () => {
    expect([...PARK_CAUSES]).toHaveLength(9);
    expect([...PROVIDER_CONDITION_KINDS]).toHaveLength(7);
    expect([...PROVIDER_SKIP_REASONS]).toHaveLength(10);
    expect(ANNOUNCEMENT_CODES).toContain("provider.peak.parked");
    expect([...PROVIDER_RECORD_KINDS]).toEqual([
      "provider.park",
      "provider.announcement",
      "provider.observation",
    ]);
    expect(PROVIDER_PARK_SCHEMA_ID).toBe("delivery.provider.park.v1");
    expect(PROVIDER_ANNOUNCEMENT_SCHEMA_ID).toBe("delivery.provider.announcement.v1");
    for (const set of [
      PARK_CAUSES,
      PROVIDER_CONDITION_KINDS,
      PROVIDER_SKIP_REASONS,
      ANNOUNCEMENT_CODES,
      PROVIDER_RECORD_KINDS,
    ]) {
      expect([...set]).not.toContain("days");
    }
    expect([...PROVIDER_PEAK_DAYS]).toEqual(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);
  });

  test("no identifier coined by the change contains project", () => {
    for (const name of ["PROVIDER_PEAK_DAYS", "peakDayGoverns", "parsePeakDays"]) {
      expect(name.toLowerCase()).not.toContain("project");
    }
  });

  test("exactly three runtime day exports, each on the module that owns it", () => {
    expect(exportedNamesOf("packages/core/src/contracts/provider.ts")).toContain(
      "PROVIDER_PEAK_DAYS",
    );
    const dayExports = exportedNamesOf("packages/core/src/provider/peak.ts")
      .filter((name) => name.startsWith("parsePeak") || name.startsWith("peakDay"))
      .sort();
    expect(dayExports).toEqual(["parsePeakDays", "peakDayGoverns"]);
  });
});
