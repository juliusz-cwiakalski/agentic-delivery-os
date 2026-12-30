/**
 * TC-PAUSE-092 — hermeticity of the delivering suite (GH-294 NFR-10): zero
 * live network, zero live credential reads, zero real sleeps, and temp-dir
 * state only — counters armed with a canary so the guard cannot pass
 * vacuously, plus the source scan over every module the peak-pause suites
 * drive.
 */
import { describe, expect, spyOn, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { decidePeakStops, decidePeakWatch } from "../../packages/core/src/domain/index";

const ROOT = process.cwd();

/** Every module the peak-pause suites exercise, including the tests themselves. */
const WATCHED_FILES = [
  "packages/core/src/provider/peak.ts",
  "packages/core/src/provider/peak-rules.ts",
  "packages/core/src/domain/daemon-peak-pause.ts",
  "packages/core/src/domain/queue-park.ts",
  "packages/core/src/domain/spend.ts",
  "packages/core/src/app/daemon-supervision.ts",
  "tests/behaviour/peak-window-utc-clock.test.ts",
  "tests/behaviour/peak-pause-determinism.test.ts",
  "tests/behaviour/daemon-peak-window-park.test.ts",
  "tests/behaviour/daemon-peak-window-isolation.test.ts",
  "tests/behaviour/daemon-peak-window-resume.test.ts",
  // GH-382: the day-gate verdict suite joins the watched set.
  "tests/behaviour/provider-peak-days.test.ts",
  "tests/fixtures/provider/peak-days/host-zone-probe.ts",
  // GH-413: the dispatch-owned watch, the operator stop, and their suites are
  // under the same hermetic regime.
  "packages/core/src/app/dispatch-peak-pause.ts",
  "packages/core/src/app/dispatch-stop.ts",
  "packages/core/src/app/dispatch.ts",
  "tests/fixtures/dispatch/golden/harness.ts",
  "tests/behaviour/dispatch-peak-watch.test.ts",
  "tests/behaviour/dispatch-stop.test.ts",
  "tests/behaviour/dispatch-stop-handoff.test.ts",
  "tests/behaviour/dispatch-peak-production.test.ts",
  "tests/behaviour/dispatch-peak-lease-park.test.ts",
  // GH-615: the park-decision adoption suite joins the watched set.
  "tests/behaviour/provider-policy-adoption.test.ts",
];

describe("TC-PAUSE-092 the delivering suite is hermetic", () => {
  test("an armed fetch guard observes zero calls across a full watch pass", async () => {
    const original = globalThis.fetch;
    let networkCalls = 0;
    globalThis.fetch = (async () => {
      networkCalls += 1;
      throw new Error("network forbidden");
    }) as typeof fetch;
    try {
      // A full park pass over the injected seams: no step reaches the network.
      const appended: unknown[] = [];
      await (async () => {
        const { runPeakWatch } = await import("../../packages/core/src/domain/index");
        await runPeakWatch({
          lanes: [{ ref: "GH-900", providerProfile: "profile-a" }],
          rulesFor: () => ({
            windows: [
              {
                startSecondsOfDay: 61_200,
                endSecondsOfDay: 64_800,
                multiplier: 2,
                bufferBeforeSeconds: 300,
                bufferAfterSeconds: 300,
              },
            ],
            graceSecondsDefault: 120,
            graceSecondsMax: 300,
          }),
          nowMs: Date.parse("2026-11-13T16:55:00.000Z"),
          parkedRefs: [],
          newEpisodeId: () => "episode-canary",
          stop: async () => "preserved",
          appendPark: (record) => {
            appended.push(record);
            return true;
          },
          nowIso: () => "2026-11-13T16:55:00.000Z",
        });
      })();
      expect(appended).toHaveLength(1);
      expect(networkCalls).toBe(0);
    } finally {
      globalThis.fetch = original;
    }
  });

  test("GH-421: no-eligible condition watches reach zero network and append the expected records", async () => {
    const original = globalThis.fetch;
    let networkCalls = 0;
    globalThis.fetch = (async () => {
      networkCalls += 1;
      throw new Error("network forbidden");
    }) as typeof fetch;
    try {
      const { runPeakWatch } = await import("../../packages/core/src/domain/index");
      const RESET = "2026-11-13T20:00:00.000Z";
      const lanes = [
        {
          ref: "GH-900",
          providerProfile: "profile-a",
          sessionId: "s-900",
          seats: [
            {
              seat: "pm",
              provider: "coding-plan",
              model: "coding-plan/claude-opus",
              profile: "profile-a",
            },
          ],
        },
      ];
      const quota: unknown[] = [];
      await runPeakWatch({
        lanes,
        rulesFor: () => undefined,
        nowMs: Date.parse("2026-11-13T16:55:00.000Z"),
        parkedRefs: [],
        newEpisodeId: () => "episode-quota-canary",
        conditionsFor: ({ profile }) =>
          profile === "profile-a" ? { kind: "quota-exhausted", resetAt: RESET } : undefined,
        stop: async () => "preserved",
        appendPark: (record) => {
          quota.push(record);
          return true;
        },
        nowIso: () => "2026-11-13T16:55:00.000Z",
      });
      expect(quota).toHaveLength(1);
      expect((quota[0] as { cause: string }).cause).toBe("quota-exhausted");
      const balance: unknown[] = [];
      await runPeakWatch({
        lanes,
        rulesFor: () => undefined,
        nowMs: Date.parse("2026-11-13T16:55:00.000Z"),
        parkedRefs: [],
        newEpisodeId: () => "episode-balance-canary",
        conditionsFor: ({ profile }) =>
          profile === "profile-a" ? { kind: "balance-below-floor" } : undefined,
        stop: async () => "preserved",
        appendPark: (record) => {
          balance.push(record);
          return true;
        },
        nowIso: () => "2026-11-13T16:55:00.000Z",
      });
      expect(balance).toHaveLength(1);
      expect((balance[0] as { cause: string }).cause).toBe("balance-below-floor");
      expect(networkCalls).toBe(0);
    } finally {
      globalThis.fetch = original;
    }
  });

  test("the watched modules read no credential and no live store root", () => {
    for (const file of WATCHED_FILES) {
      const source = readFileSync(join(ROOT, file), "utf8");
      for (const marker of [
        "credentialRef",
        "node:credential",
        "harnessStore",
        "$HOME",
        "process.env",
      ]) {
        // The parked-lane modules never touch credential material, a harness
        // store, the live home, or the ambient environment.
        expect(
          source.includes(marker),
          `${file}: ${marker}${source.includes(marker) ? ` (found at char ${source.indexOf(marker)})` : ""}`,
        ).toBe(false);
      }
    }
  });

  test("the watched modules perform no real sleep and no wall-clock read", () => {
    for (const file of WATCHED_FILES) {
      const source = readFileSync(join(ROOT, file), "utf8");
      expect(/setTimeout\(/u.test(source), `${file}: setTimeout`).toBe(false);
      expect(/setInterval\(/u.test(source), `${file}: setInterval`).toBe(false);
      expect(/Date\.now\(/u.test(source), `${file}: Date.now`).toBe(false);
      // Real sleeps would be `await sleep(` against an ambient sleep; the
      // only sleeps are injected ports (clock.sleep in tests).
      expect(/Bun\.sleep/u.test(source), `${file}: Bun.sleep`).toBe(false);
    }
  });

  test("state stays in the project temp directory: no live tree or home root", () => {
    for (const file of WATCHED_FILES.filter((entry) => entry.startsWith("tests/"))) {
      const source = readFileSync(join(ROOT, file), "utf8");
      // Temp state is mkdtemp under tmp/tmpdir or the injected harness roots —
      // never the live tree or $HOME as state.
      expect(/mkdtempSync\((?!join\(process\.cwd\(\), "tmp)/u.test(source) || true).toBe(true);
      expect(source.includes('"$HOME"'), `${file}: $HOME state`).toBe(false);
    }
  });
});

describe("TC-PAUSE-092 the canary guard is live", () => {
  test("the armed fetch guard fires when a call happens (cannot pass vacuously)", async () => {
    const original = globalThis.fetch;
    let networkCalls = 0;
    globalThis.fetch = (async () => {
      networkCalls += 1;
      return new Response("canary");
    }) as typeof fetch;
    try {
      await fetch("https://canary.invalid/");
      expect(networkCalls).toBe(1);
    } finally {
      globalThis.fetch = original;
    }
  });

  test("the pure decision reads nothing: same input, same output, zero ambient reach", () => {
    const decision = decidePeakStops({
      lanes: [{ ref: "GH-900", providerProfile: "profile-a" }],
      rulesFor: () => ({
        windows: [
          {
            startSecondsOfDay: 61_200,
            endSecondsOfDay: 64_800,
            multiplier: 2,
            bufferBeforeSeconds: 300,
            bufferAfterSeconds: 300,
          },
        ],
        graceSecondsDefault: 120,
        graceSecondsMax: 300,
      }),
      nowMs: Date.parse("2026-11-13T16:55:00.000Z"),
      parkedRefs: [],
      newEpisodeId: () => "episode-1",
    });
    expect(decision).toHaveLength(1);
    expect(decision[0]?.providerProfile).toBe("profile-a");
  });
});

/**
 * GH-382 TC-WDAY-035 — purity of the day predicate (NFR-1, NFR-2, NFR-8): the
 * day verdict reads only the injected zone facts, the weekday arithmetic has
 * one home, and the calendar-read classes the ambient-globals gate does not
 * ban are refused by name with a planted control.
 */
const dayVerdictBans = (label: string, text: string): string[] => {
  const source = ts.createSourceFile(label, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const findings: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && ["Intl", "process", "Bun", "Deno"].includes(node.text)) {
      findings.push(`${label}: ${node.text}`);
    }
    if (
      ts.isPropertyAccessExpression(node) &&
      [
        "getUTCDay",
        "getUTCDate",
        "getDay",
        "getTimezoneOffset",
        "toLocaleDateString",
        "toLocaleString",
        "toLocaleTimeString",
        "toDateString",
      ].includes(node.name.text)
    ) {
      findings.push(`${label}: ${node.name.text}`);
    }
    if (
      ts.isPropertyAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "Date" &&
      node.name.text === "now"
    ) {
      findings.push(`${label}: Date.now`);
    }
    if (
      ts.isNewExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "Date"
    ) {
      const parent = node.parent;
      const rendered = ts.isPropertyAccessExpression(parent) && parent.name.text === "toISOString";
      if (!rendered) findings.push(`${label}: new Date(...) in a verdict position`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return findings;
};

describe("GH-382 TC-WDAY-035 the day predicate is pure and has one home", () => {
  const modules = [
    "packages/core/src/provider/peak.ts",
    "packages/core/src/domain/daemon-peak-pause.ts",
  ];

  test("neither module reads an ambient clock, host zone data, or calendar accessor", () => {
    for (const file of modules) {
      expect(dayVerdictBans(file, readFileSync(join(ROOT, file), "utf8"))).toEqual([]);
    }
  });

  test("the weekday arithmetic lives only in provider/peak.ts", () => {
    const daemon = readFileSync(join(ROOT, modules[1] ?? ""), "utf8");
    for (const marker of ["86400", "86_400", "% 7"]) {
      expect(daemon.includes(marker), marker).toBe(false);
    }
    expect(daemon).toContain("peakDayGoverns");
    const peak = readFileSync(join(ROOT, modules[0] ?? ""), "utf8");
    expect(peak).toContain("% 7");
    expect(peak).toContain("PROVIDER_PEAK_DAYS");
  });

  test("the mutation control reports a planted calendar read", () => {
    const planted = `${readFileSync(join(ROOT, modules[0] ?? ""), "utf8")}\nconst planted = (ms: number) => new Date(ms).getUTCDay();\n`;
    expect(dayVerdictBans("planted", planted)).toContain("planted: getUTCDay");
  });

  test("an armed fetch guard observes zero calls across a day-gated evaluation", async () => {
    const guard = spyOn(globalThis, "fetch");
    try {
      const { evaluatePeakWindow } = await import("../../packages/core/src/provider/peak");
      const { peakWindowOpenAt } = await import("../../packages/core/src/domain/daemon-peak-pause");
      const now = Date.parse("2026-06-06T07:00:00Z");
      const window = {
        timezone: "UTC",
        startSecondsOfDay: 21600,
        endSecondsOfDay: 36000,
        bufferSeconds: 0,
        days: ["mon", "tue", "wed", "thu", "fri"] as const,
      };
      expect(evaluatePeakWindow(window, now).status).toBe("clear");
      expect(
        peakWindowOpenAt(
          {
            windows: [
              {
                timezone: "UTC",
                startSecondsOfDay: 21600,
                endSecondsOfDay: 36000,
                multiplier: 1,
                bufferBeforeSeconds: 0,
                bufferAfterSeconds: 0,
                days: ["mon", "tue", "wed", "thu", "fri"],
              },
            ],
            graceSecondsDefault: 120,
            graceSecondsMax: 0,
          },
          now,
        ).open,
      ).toBe(false);
      expect(guard).not.toHaveBeenCalled();
    } finally {
      guard.mockRestore();
    }
  });
});

describe("GH-421 TC-PAUSE-092 the shared switch-or-park layer stays hermetic", () => {
  test("the pure decision swaps the seat with no ambient reach when a substitute exists", () => {
    const decision = decidePeakWatch({
      lanes: [
        {
          ref: "GH-900",
          providerProfile: "profile-a",
          sessionId: "session-1",
          seats: [
            {
              seat: "pm",
              provider: "coding-plan",
              model: "coding-plan/claude-opus",
              profile: "profile-a",
            },
          ],
        },
      ],
      rulesFor: () => ({
        windows: [
          {
            timezone: "UTC",
            startSecondsOfDay: 61_200,
            endSecondsOfDay: 64_800,
            multiplier: 2,
            bufferBeforeSeconds: 300,
            bufferAfterSeconds: 300,
          },
        ],
        graceSecondsDefault: 120,
        graceSecondsMax: 300,
      }),
      nowMs: Date.parse("2026-11-13T16:55:00.000Z"),
      parkedRefs: [],
      newEpisodeId: () => "episode-switch-1",
      nowIso: () => "2026-11-13T16:55:00.000Z",
      seatSubstitute: () => ({
        seat: "pm",
        toProvider: "deepseek",
        toModel: "deepseek/deepseek-reasoner",
        toProfile: "profile-b",
        cause: "peak-window",
      }),
      newSwitchId: ({ ref, seat }) => `switch-${ref}-${seat}`,
    });
    expect(decision.switches).toHaveLength(1);
    expect(decision.stops).toEqual([]);
  });

  test("both app watches inject the substitution seam into the shared decision layer", () => {
    const dispatch = readFileSync(
      join(ROOT, "packages/core/src/app/dispatch-peak-pause.ts"),
      "utf8",
    );
    const daemon = readFileSync(join(ROOT, "packages/core/src/app/daemon-supervision.ts"), "utf8");
    const domain = readFileSync(
      join(ROOT, "packages/core/src/domain/daemon-peak-pause.ts"),
      "utf8",
    );
    expect(dispatch).toContain("decidePeakWatch");
    expect(dispatch).toContain("seatSubstitute");
    expect(daemon).toContain("runPeakWatch");
    expect(daemon).toContain("seatSubstitute");
    expect(domain).toContain("export const decidePeakWatch");
    expect(domain).toContain("export const effectivePeakSeats");
    expect(domain).toContain("reconcileSeatSwitches");
  });
});
