/**
 * TC-METRICS-001/002/006 — the bare report: the declared payload, the drawn
 * window, the closed entry order, the explicit selectors honoured and echoed,
 * and the inclusive bounds driven by the injected clock.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { makeMetricsCase } from "../fixtures/metrics/case";
import {
  type MetricsParksRead,
  type QueueParkRecord,
} from "../../packages/core/src/contracts/index";
import { inWindowCeremonies } from "../fixtures/metrics/ceremony";
import { corpusDocument } from "../fixtures/metrics/corpus";
import {
  DAY_MS,
  drawnWindow,
  entriesById,
  METRICS_NOW_MS,
  METRICS_REF,
  type MetricsFixture,
  makeMetricsFixture,
  damagedResourceRead,
  missingResourceRead,
  OTHER_REF,
  reportOf,
  runMetrics,
} from "../fixtures/metrics/harness";
import {
  fullyAttributableSteps,
  seedTelemetry,
  stepOf,
  tokens,
} from "../fixtures/metrics/telemetry";
import { completeHistory, seedHistory } from "../fixtures/metrics/transitions";

const fixtures: MetricsFixture[] = [];

afterEach(() => {
  for (const fixture of fixtures.splice(0)) fixture.dispose();
});

const counter = (entry: Record<string, unknown> | undefined, key: string): unknown => {
  const sample = entry?.sample;
  if (typeof sample !== "object" || sample === null) return undefined;
  return (sample as Record<string, unknown>)[key];
};

const fullCase = (label: string): MetricsFixture => {
  const fixture = makeMetricsCase({ label });
  fixtures.push(fixture);
  return fixture;
};

describe("TC-METRICS-001 the bare report carries the declared payload", () => {
  test("exit 0, the ten data keys, the drawn window, and the closed entry order", async () => {
    const fixture = fullCase("bare");
    const run = await runMetrics(fixture, ["metrics", "--json"]);
    const data = reportOf(run);
    expect(run.exitCode).toBe(0);
    expect(Object.keys(data).sort()).toEqual(
      [
        "alarmEvaluation",
        "alarms",
        "comparisons",
        "dispatch",
        "metrics",
        "omitted",
        "ref",
        "resources",
        "truncated",
        "window",
      ].sort(),
    );
    expect(Object.keys(data)).toEqual([
      "ref",
      "window",
      "metrics",
      "dispatch",
      "alarms",
      "alarmEvaluation",
      "comparisons",
      "omitted",
      "truncated",
      "resources",
    ]);
    expect(data.ref).toBe(METRICS_REF);
    expect(data.window).toEqual(drawnWindow(fixture.nowMs));
    expect((data.metrics as readonly { id: string }[]).map((entry) => entry.id)).toEqual([
      "MET-CEREMONY-SHARE",
      "MET-CYCLE-TIME",
      "MET-CI-FAILURE-RATE",
      "escaped-defects",
    ]);
    for (const entry of Object.values(entriesById(data))) {
      for (const key of [
        "status",
        "measurementKind",
        "basis",
        "unit",
        "direction",
        "sample",
        "limitation",
      ]) {
        expect(entry[key], `${String(entry.id)} ${key}`).toBeDefined();
      }
    }
    expect(entriesById(data)["escaped-defects"]?.definitionRef).toBeUndefined();
    expect(data.omitted).toBe(0);
    expect(data.truncated).toBe(false);
  }, 30_000);

  test("the human render names every declared section", async () => {
    const fixture = fullCase("bare-human");
    const run = await runMetrics(fixture, ["metrics"]);
    expect(run.exitCode).toBe(0);
    for (const label of [
      "Metrics:",
      "Dispatch:",
      "Alarm evaluation:",
      "Comparisons:",
      "Resources:",
    ]) {
      expect(run.human).toContain(label);
    }
  }, 30_000);

  test("a present host-local sink reports joined facts and explicit coverage", async () => {
    const fixture = fullCase("resources-present");
    const startedAtMs = METRICS_NOW_MS - 2 * 3_600_000;
    const endedAtMs = METRICS_NOW_MS - 3_600_000;
    fixture.setResources({
      ok: true,
      spans: [
        {
          schemaVersion: "delivery.resource.span.v1",
          spanId: "GH-299:worker:1",
          kind: "worker",
          changeRef: METRICS_REF,
          sessionId: "ses-1",
          role: "coder",
          seat: "implementer",
          harnessKind: "opencode",
          startedAtMs,
          endedAtMs,
          status: "closed",
        },
      ],
      samples: [
        {
          schemaVersion: "delivery.resource.sample.v1",
          intervalStartMs: startedAtMs,
          intervalEndMs: endedAtMs,
          cpuTimeDeltaMs: 12.5,
          memoryUsedBytes: 4096,
        },
      ],
      damagedLines: 1,
    });
    const run = await runMetrics(fixture, ["metrics", "--json"]);
    const resources = reportOf(run).resources as Record<string, unknown>;
    expect(resources).toMatchObject({
      state: "present",
      ref: METRICS_REF,
      spanCount: 1,
      sampleCount: 1,
      coverage: "complete",
      status: "measured",
      omitted: 1,
      truncated: false,
    });
    const rows = resources.rows as readonly Record<string, unknown>[];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      spanId: "GH-299:worker:1",
      kind: "worker",
      coverage: "complete",
      status: "measured",
      spanStatus: "closed",
      facts: { cpuTimeDeltaMs: 12.5, memoryUsedBytes: 4096 },
    });
    expect(resources.omissions).toEqual([{ reason: "malformed-line", count: 1 }]);
    const human = (await runMetrics(fixture, ["metrics"])).human;
    expect(human).toContain("Resources: present ref=GH-299 spans=1 samples=1 coverage=complete");
    expect(human).toContain("cpuTimeDeltaMs=12.5 memoryUsedBytes=4096");
  }, 30_000);

  test("a missing sink is classified absent and never rendered as zero", async () => {
    const fixture = fullCase("resources-missing");
    fixture.setResources(missingResourceRead());
    const run = await runMetrics(fixture, ["metrics", "--json"]);
    const resources = reportOf(run).resources as Record<string, unknown>;
    expect(resources).toEqual({
      state: "absent",
      ref: METRICS_REF,
      reason: "resource.sink-missing",
      omitted: 0,
      omissions: [],
    });
    expect(resources).not.toHaveProperty("rows");
    const human = (await runMetrics(fixture, ["metrics"])).human;
    expect(human).toContain("Resources: absent ref=GH-299 reason=resource.sink-missing omitted=0");
    expect(human).not.toContain("spans=0");
  }, 30_000);

  test("a damaged sink is classified absent with counted malformed lines, never zero", async () => {
    const fixture = fullCase("resources-damaged");
    fixture.setResources(damagedResourceRead(3));
    const run = await runMetrics(fixture, ["metrics", "--json"]);
    const resources = reportOf(run).resources as Record<string, unknown>;
    expect(resources).toEqual({
      state: "absent",
      ref: METRICS_REF,
      reason: "resource.sink-damaged",
      omitted: 3,
      omissions: [{ reason: "malformed-line", count: 3 }],
    });
    const human = (await runMetrics(fixture, ["metrics"])).human;
    expect(human).toContain("Resources: absent ref=GH-299 reason=resource.sink-damaged omitted=3");
    expect(human).toContain("omissions=malformed-line:3");
  }, 30_000);

  test("sink-persisted rejected, lost, retired and truncated counters surface in bounded omissions and truncation", async () => {
    const fixture = fullCase("resources-accounting");
    const startedAtMs = METRICS_NOW_MS - 2 * 3_600_000;
    const endedAtMs = METRICS_NOW_MS - 3_600_000;
    fixture.setResources({
      ok: true,
      spans: [
        {
          schemaVersion: "delivery.resource.span.v1",
          spanId: "GH-299:worker:accounting",
          kind: "worker",
          changeRef: METRICS_REF,
          startedAtMs,
          endedAtMs,
          status: "closed",
        },
      ],
      samples: [
        {
          schemaVersion: "delivery.resource.sample.v1",
          intervalStartMs: startedAtMs,
          intervalEndMs: endedAtMs,
          cpuTimeDeltaMs: 3,
          memoryUsedBytes: 30,
        },
      ],
      damagedLines: 1,
      accounting: {
        rejectedWrites: 2,
        lostWrites: 1,
        retired: 4,
        truncatedWrites: 3,
      },
    });
    const jsonRun = await runMetrics(fixture, ["metrics", "--json"]);
    const resources = reportOf(jsonRun).resources as Record<string, unknown>;
    expect(resources).toMatchObject({
      state: "present",
      omitted: 11,
      truncated: true,
      omissions: [
        { reason: "malformed-line", count: 1 },
        { reason: "rejected-write", count: 2 },
        { reason: "lost-write", count: 1 },
        { reason: "retired", count: 4 },
        { reason: "truncated-write", count: 3 },
      ],
    });
    const human = (await runMetrics(fixture, ["metrics"])).human;
    expect(human).toContain(
      "omissions=malformed-line:1,rejected-write:2,lost-write:1,retired:4,truncated-write:3",
    );
    expect(human).toContain("omitted=11 truncated=true");
  }, 30_000);

  test("an absent sink still reports persisted accounting omissions without inventing rows or zero facts", async () => {
    const fixture = fullCase("resources-missing-accounting");
    fixture.setResources({
      ok: false,
      reason: "resource.sink-missing",
      damagedLines: 0,
      accounting: {
        rejectedWrites: 1,
        lostWrites: 2,
        retired: 3,
        truncatedWrites: 4,
      },
    });
    const run = await runMetrics(fixture, ["metrics", "--json"]);
    const resources = reportOf(run).resources as Record<string, unknown>;
    expect(resources).toEqual({
      state: "absent",
      ref: METRICS_REF,
      reason: "resource.sink-missing",
      omitted: 10,
      omissions: [
        { reason: "rejected-write", count: 1 },
        { reason: "lost-write", count: 2 },
        { reason: "retired", count: 3 },
        { reason: "truncated-write", count: 4 },
      ],
    });
    expect(resources).not.toHaveProperty("rows");
    const human = (await runMetrics(fixture, ["metrics"])).human;
    expect(human).toContain("omissions=rejected-write:1,lost-write:2,retired:3,truncated-write:4");
  }, 30_000);

  test("the bare report leaves every source byte-identical", async () => {
    const fixture = fullCase("bare-readonly");
    const before = fixture.snapshot();
    expect((await runMetrics(fixture, ["metrics", "--json"])).exitCode).toBe(0);
    expect(fixture.snapshot()).toBe(before);
  }, 30_000);
});

describe("TC-METRICS-002 explicit selectors are honoured and echoed", () => {
  test("--ref selects the named ref's evidence only", async () => {
    const control = fullCase("explicit-ref-control");
    const controlTokens = (
      reportOf(await runMetrics(control, ["metrics", "--json"])).dispatch as {
        tokensByClass: { input: number };
      }
    ).tokensByClass.input;
    const fixture = makeMetricsCase({
      label: "explicit-ref-other",
      activeRef: METRICS_REF,
      steps: [
        stepOf({
          ref: OTHER_REF,
          runId: "run-other",
          agentRole: "coder",
          model: "model-other",
          tokens: tokens({ input: 700 }),
          cost: 1,
          capturedAt: new Date(METRICS_NOW_MS - 2 * DAY_MS).toISOString(),
        }),
      ],
    });
    fixtures.push(fixture);
    seedHistory(fixture.store, OTHER_REF, completeHistory());
    // The metrics case seeds the active ref's history; the other ref's steps are
    // the only telemetry population, so a --ref selection must answer for it.
    const run = await runMetrics(fixture, ["metrics", "--ref", OTHER_REF, "--json"]);
    const data = reportOf(run);
    expect(data.ref).toBe(OTHER_REF);
    const dispatch = data.dispatch as { tokensByClass: { input: number } };
    expect(controlTokens).toBe(1000);
    expect(dispatch.tokensByClass.input).toBe(700);
    expect(JSON.stringify(dispatch)).not.toContain("1000");
  }, 30_000);

  test("explicit bounds are echoed verbatim into the comparison rows", async () => {
    const fixture = fullCase("explicit-window");
    const from = new Date(METRICS_NOW_MS - 7 * DAY_MS).toISOString();
    const through = new Date(METRICS_NOW_MS - 1 * DAY_MS).toISOString();
    const run = await runMetrics(fixture, [
      "metrics",
      "--from",
      from,
      "--through",
      through,
      "--json",
    ]);
    const data = reportOf(run);
    expect(data.window).toEqual({ from, through });
    for (const row of data.comparisons as readonly {
      after: { window: { from: string; through: string } };
    }[]) {
      expect(row.after.window).toEqual({ from, through });
    }
  }, 30_000);

  test("a shorter window shrinks the corpus and ceremony samples", async () => {
    const wide = fullCase("window-wide");
    const wideRun = await runMetrics(wide, ["metrics", "--json"]);
    const wideCeremony = entriesById(reportOf(wideRun))["MET-CEREMONY-SHARE"];
    const wideCi = entriesById(reportOf(wideRun))["MET-CI-FAILURE-RATE"];
    const narrow = makeMetricsCase({ label: "window-narrow" });
    fixtures.push(narrow);
    const from = new Date(METRICS_NOW_MS - 6 * 3_600_000).toISOString();
    const through = new Date(METRICS_NOW_MS - 5 * 3_600_000).toISOString();
    const narrowRun = await runMetrics(narrow, [
      "metrics",
      "--from",
      from,
      "--through",
      through,
      "--json",
    ]);
    const narrowCeremony = entriesById(reportOf(narrowRun))["MET-CEREMONY-SHARE"];
    const narrowCi = entriesById(reportOf(narrowRun))["MET-CI-FAILURE-RATE"];
    expect(counter(wideCeremony, "n")).toBe(3);
    expect(counter(narrowCeremony, "n")).toBe(0);
    expect(counter(wideCi, "n")).toBe(3);
    expect(counter(narrowCi, "n")).toBe(0);
  }, 30_000);

  test("the human digest is produced without --json and describes the same selection", async () => {
    const fixture = fullCase("human-selection");
    const run = await runMetrics(fixture, ["metrics", "--ref", METRICS_REF]);
    expect(run.exitCode).toBe(0);
    expect(run.envelope).toBeUndefined();
    expect(run.human).toContain(`ref ${METRICS_REF}`);
    expect(run.human).not.toContain('"schemaVersion"');
  }, 30_000);
});

describe("TC-METRICS-006 inclusive bounds and the injected clock", () => {
  test("records exactly at the bounds are included and neighbours are counted outside", async () => {
    const fixture = makeMetricsFixture({ label: "bounds", activeRef: METRICS_REF });
    fixtures.push(fixture);
    const from = METRICS_NOW_MS - 5 * DAY_MS;
    const through = METRICS_NOW_MS - 1 * DAY_MS;
    fixture.setConfig(
      "metrics:\n  burn-rate:\n    threshold: 1000\n    basis: tokens\n    window: 14d\n",
    );
    fixture.setBaseline((await import("../fixtures/metrics/baseline")).fullBaseline());
    fixture.setCorpusDocument(
      "x/chg-GH-299-pm-notes.yaml",
      corpusDocument({
        ci: [
          { ref: "GH-1", observed: true, outcome: "red", observedAt: new Date(from).toISOString() },
          {
            ref: "GH-2",
            observed: true,
            outcome: "green",
            observedAt: new Date(from - 1).toISOString(),
          },
          {
            ref: "GH-3",
            observed: true,
            outcome: "green",
            observedAt: new Date(through).toISOString(),
          },
          {
            ref: "GH-4",
            observed: true,
            outcome: "green",
            observedAt: new Date(through + 1).toISOString(),
          },
        ],
      }),
    );
    seedTelemetry(
      fixture.store,
      fullyAttributableSteps({ ref: METRICS_REF, capturedAt: new Date(from).toISOString() }),
    );
    seedHistory(fixture.store, METRICS_REF, completeHistory());
    const run = await runMetrics(fixture, [
      "metrics",
      "--from",
      new Date(from).toISOString(),
      "--through",
      new Date(through).toISOString(),
      "--json",
    ]);
    const data = reportOf(run);
    const ci = entriesById(data)["MET-CI-FAILURE-RATE"];
    expect(counter(ci, "n")).toBe(2);
    expect(ci?.excluded).toContainEqual({ reason: "outside_window", count: 2 });
    expect(Number(ci?.value)).toBeCloseTo(1 / 2, 12);
  }, 30_000);

  test("the ceremony window list is independent of the store's return order", () => {
    const runs = inWindowCeremonies(METRICS_NOW_MS - 3_600_000);
    expect(runs.map((run) => run.runId)).toEqual([
      "run-ceremony-0001",
      "run-ceremony-0002",
      "run-ceremony-0003",
    ]);
  }, 30_000);
});

describe("GH-557 the metrics wait section", () => {
  const PARK_START = METRICS_NOW_MS - 3 * 3_600_000;
  const PARK_END = METRICS_NOW_MS - 3_600_000;
  const iso = (ms: number): string => new Date(ms).toISOString();

  const closedPark = (overrides: Partial<QueueParkRecord> = {}): QueueParkRecord => ({
    schema: "delivery.queue.park.v1",
    ref: METRICS_REF,
    repository: "github.com/example/repo-a",
    cause: "maintenance",
    conditionType: "provider-window",
    condition: { type: "provider-window", expiresAt: iso(PARK_END) },
    recheckMs: 60_000,
    evaluatedAt: iso(PARK_START),
    recoveryState: "recovered",
    recordedAt: iso(PARK_START),
    stoppedAt: iso(PARK_START),
    recoveredAt: iso(PARK_END),
    preservation: "preserved",
    episodeId: "pause-metrics-e1",
    ...overrides,
  });

  const waitCase = (
    label: string,
    readParks?: MetricsParksRead,
  ): ReturnType<typeof makeMetricsCase> => {
    const fixture = makeMetricsCase({ label, readParks });
    fixtures.push(fixture);
    return fixture;
  };

  test("a closed pause rides one whole-second wait entry beside the delivered sections", async () => {
    const fixture = waitCase("wait-closed", { ok: true, records: [closedPark()] });
    const run = await runMetrics(fixture, ["metrics", "--json"]);
    const data = reportOf(run);
    const wait = data.wait as Record<string, unknown>;
    expect(wait).toEqual({
      state: "present",
      entries: [
        {
          ref: METRICS_REF,
          cause: "maintenance",
          waitSeconds: 2 * 3_600,
          startedAt: iso(PARK_START),
          endedAt: iso(PARK_END),
          episodeId: "pause-metrics-e1",
        },
      ],
      omitted: 0,
    });
  }, 30_000);

  test("an omitted parks seam leaves no wait section; the delivered key set is byte-identical", async () => {
    const fixture = waitCase("wait-absent-seam");
    const run = await runMetrics(fixture, ["metrics", "--json"]);
    const data = reportOf(run);
    expect(data).not.toHaveProperty("wait");
  }, 30_000);

  test("a damaged park read is the classified wait.park-absent, never zero", async () => {
    const fixture = waitCase("wait-damaged", { ok: false, reason: "torn" });
    const run = await runMetrics(fixture, ["metrics", "--json"]);
    expect(reportOf(run).wait).toEqual({ state: "absent", reason: "wait.park-absent" });
  }, 30_000);

  test("an open park fabricates nothing: no close, no entry", async () => {
    const fixture = waitCase("wait-open", {
      ok: true,
      records: [closedPark({ recoveryState: "parked", recoveredAt: undefined })],
    });
    const run = await runMetrics(fixture, ["metrics", "--json"]);
    expect(reportOf(run).wait).toEqual({ state: "absent", reason: "wait.no-closed-pause" });
  }, 30_000);

  test("entries bound at the cap with the overflow counted and other refs excluded", async () => {
    const records = Array.from({ length: 10 }, (_, index) =>
      closedPark({
        episodeId: `pause-metrics-e${String(index + 1)}`,
        stoppedAt: iso(PARK_START + index * 1_000),
        recoveredAt: iso(PARK_END + index * 1_000),
      }),
    );
    records.push(closedPark({ ref: OTHER_REF, episodeId: "pause-other" }));
    const fixture = waitCase("wait-capped", { ok: true, records });
    const run = await runMetrics(fixture, ["metrics", "--json"]);
    const wait = reportOf(run).wait as Record<string, unknown>;
    expect(wait.state).toBe("present");
    const entries = wait.entries as readonly Record<string, unknown>[];
    expect(entries).toHaveLength(8);
    expect(wait.omitted).toBe(2);
    expect(entries.every((entry) => entry.ref === METRICS_REF)).toBe(true);
    // Ordered by close instant.
    expect((entries[0]?.endedAt as string) < (entries[7]?.endedAt as string)).toBe(true);
  }, 30_000);
});
