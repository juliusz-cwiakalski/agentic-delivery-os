/**
 * TC-RETRO-035 / TC-RETRO-036 / TC-RETRO-037 / TC-RETRO-039 / TC-RETRO-040 —
 * the four-key report data, provenance resolution, follow-through read-fold,
 * null retro success, tamper handling, and scope selection.
 */
import { describe, expect, test } from "bun:test";
import { collectRetro, reportRetro } from "../../packages/core/src/domain/retro";
import {
  MERGE_HELD_LANDING_SCHEMA,
  RETRO_MAX_HELD_EPISODES,
  type MergeHeldLandingRecord,
} from "../../packages/core/src/contracts/index";
import {
  auditOutcome,
  auditRecord,
  collectDeps,
  makeRetroDir,
  mutateContent,
  type RetroFixture,
  reportDeps,
  transitionRecord,
} from "../fixtures/retro/harness";

const change = (ref: string, completedAt: string) => ({
  changeRef: ref,
  completedAt,
  transitions: [transitionRecord({ changeRef: ref, timestamp: completedAt })],
});

const baseSources = (fixture: RetroFixture, ref: string, note = "a retro note"): void => {
  fixture.scriptAudit(auditOutcome({ records: [auditRecord()] }));
  fixture.scriptStateFamilies(ref, {
    transitions: [transitionRecord({ changeRef: ref })],
    closeouts: [{ outcome: "complete" }],
    telemetry: [],
  });
  fixture.scriptNotes(ref, { retroNotes: [note] });
};

const collectOne = (label: string, ref = "GH-232"): RetroFixture => {
  const fixture = makeRetroDir(label);
  fixture.scriptDeliveryChanges([change(ref, "2026-11-06T12:00:00Z")]);
  baseSources(fixture, ref);
  const collected = collectRetro(collectDeps(fixture));
  if (!collected.ok) throw new Error(collected.error.code);
  return fixture;
};

describe("TC-RETRO-035 report data shape and provenance", () => {
  test("data has exactly the four keys, declared finding kinds, and resolvable refs", () => {
    const fixture = collectOne("report-shape");
    const report = reportRetro(reportDeps(fixture));
    expect(report.ok).toBe(true);
    if (!report.ok || !("findings" in report.data)) return;
    expect(Object.keys(report.data).sort()).toEqual([
      "evidenceRefs",
      "findings",
      "followThrough",
      "level",
    ]);
    expect(report.data.level).toBe("change");
    const sidecar = fixture.sidecar.read();
    expect(sidecar.ok).toBe(true);
    const known = sidecar.ok
      ? new Set(sidecar.value.records.map((record) => record.traceId))
      : new Set();
    for (const ref of report.data.evidenceRefs) expect(known.has(ref)).toBe(true);
    for (const finding of report.data.findings) {
      expect([
        "retro-note",
        "collector-finding",
        "truth-check",
        "tamper-flag",
        "malformed-entry",
        "verified-empty",
      ]).toContain(finding.kind);
      expect(finding.evidenceRefs.length).toBeGreaterThan(0);
      for (const ref of finding.evidenceRefs) {
        if (ref.startsWith("ev-")) expect(known.has(ref)).toBe(true);
      }
    }
    expect(report.data.findings.some((finding) => finding.kind === "retro-note")).toBe(true);
  });
});

describe("TC-RETRO-036 follow-through read-fold", () => {
  test("only recorded entries fold; verified artifacts are marked, unverifiable ones are not", () => {
    const fixture = makeRetroDir("report-follow-through");
    fixture.scriptDeliveryChanges([change("GH-232", "2026-11-06T12:00:00Z")]);
    baseSources(fixture, "GH-232");
    const collected = collectRetro(
      collectDeps(fixture, {
        readFollowThrough: () => [
          { action: "add-gate", artifactRef: "artifact-1" },
          { action: "write-guide", artifactRef: "artifact-2" },
        ],
      }),
    );
    expect(collected.ok).toBe(true);
    const report = reportRetro(
      reportDeps(fixture, { verifyArtifact: (ref) => ref === "artifact-1" }),
    );
    expect(report.ok).toBe(true);
    if (!report.ok || !("followThrough" in report.data)) return;
    expect(report.data.followThrough).toEqual([
      { action: "add-gate", verdict: "verified", artifactRef: "artifact-1" },
      { action: "write-guide", verdict: "unverified", artifactRef: "artifact-2" },
    ]);
    expect(report.data.followThrough.some((entry) => entry.action === "invented")).toBe(false);
  });
});

describe("TC-RETRO-037 null retro is an explicit success", () => {
  test("a verified-empty fold renders empty findings with exit-0 success", () => {
    const fixture = makeRetroDir("report-null");
    fixture.scriptDeliveryChanges([change("GH-232", "2026-11-06T12:00:00Z")]);
    fixture.scriptAudit(auditOutcome({ records: [auditRecord()] }));
    fixture.scriptStateFamilies("GH-232", {
      transitions: [transitionRecord({ changeRef: "GH-232" })],
      closeouts: [{ outcome: "complete" }],
      telemetry: [],
    });
    fixture.scriptNotes("GH-232", { retroNotes: [] });
    expect(collectRetro(collectDeps(fixture)).ok).toBe(true);
    const report = reportRetro(reportDeps(fixture));
    expect(report.ok).toBe(true);
    if (!report.ok || !("findings" in report.data)) return;
    expect(report.data.findings).toEqual([]);
    expect(report.data.followThrough).toEqual([]);
    expect(report.data.evidenceRefs.length).toBeGreaterThan(0);
  });
});

describe("TC-RETRO-039 report performs a verified read", () => {
  test("a tampered sidecar fails tamper-flagged and never serves the altered record", () => {
    const fixture = collectOne("report-tamper");
    mutateContent(fixture, 2, (record) => {
      record.payloadRefs = ["note:tampered"];
    });
    const report = reportRetro(reportDeps(fixture));
    expect(report.ok).toBe(false);
    if (report.ok) return;
    expect(report.error.code).toBe("retro.evidence.tamper-flagged");
    expect(report.partial ?? "").not.toContain("note:tampered");
    const cleanControl = makeRetroDir("report-tamper-control");
    cleanControl.scriptDeliveryChanges([change("GH-232", "2026-11-06T12:00:00Z")]);
    baseSources(cleanControl, "GH-232");
    expect(collectRetro(collectDeps(cleanControl)).ok).toBe(true);
    expect(reportRetro(reportDeps(cleanControl)).ok).toBe(true);
  });
});

describe("TC-RETRO-040 report folds the most recent collected scope", () => {
  test("the latest run's records and counts are folded, not an older scope", () => {
    const fixture = makeRetroDir("report-scope");
    fixture.scriptDeliveryChanges([
      change("GH-1", "2026-11-06T10:00:00Z"),
      change("GH-2", "2026-11-06T12:00:00Z"),
    ]);
    baseSources(fixture, "GH-1", "older scope note");
    expect(collectRetro(collectDeps(fixture, { target: "GH-1" })).ok).toBe(true);
    baseSources(fixture, "GH-2", "newer scope note");
    expect(collectRetro(collectDeps(fixture, { target: "GH-2" })).ok).toBe(true);
    const report = reportRetro(reportDeps(fixture));
    expect(report.ok).toBe(true);
    if (!report.ok || !("findings" in report.data)) return;
    const texts = report.data.findings.map((finding) => finding.text).join("\n");
    expect(texts).toContain("newer scope note");
    expect(texts).not.toContain("older scope note");
  });
});

describe("TC-ACTION-023 the fold's registry producer adds no top-level key", () => {
  test("a registry-sourced fold keeps exactly the four delivered data keys", async () => {
    const { reportDeps } = await import("../fixtures/retro/harness");
    const { reportRetro } = await import("../../packages/core/src/domain/retro");
    const fixture = (await import("../fixtures/retro/harness")).makeRetroDir("action-fold");
    try {
      const outcome = reportRetro(
        reportDeps(fixture, {
          readFollowThrough: () => [{ action: "action-1", artifactRef: "artifact:x" }],
          verifyArtifact: () => true,
        }),
      );
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) return;
      const data = outcome.data as Record<string, unknown>;
      expect(Object.keys(data).sort()).toEqual([
        "evidenceRefs",
        "findings",
        "followThrough",
        "level",
      ]);
      expect((data.followThrough as readonly unknown[])[0]).toMatchObject({
        action: "action-1",
        verdict: "verified",
        provenance: "registry",
      });
    } finally {
      const { rmSync } = await import("node:fs");
      rmSync(fixture.root, { recursive: true, force: true });
    }
  });
});

describe("GH-568 window report held-landings listing", () => {
  const heldRecord = (overrides: Partial<MergeHeldLandingRecord> = {}): MergeHeldLandingRecord => ({
    schema: MERGE_HELD_LANDING_SCHEMA,
    changeRef: "GH-700",
    headSha: "e".repeat(40),
    heldSince: "2026-12-16T11:00:00.000Z",
    observedAt: "2026-12-16T11:00:00.000Z",
    ageMs: 0,
    budgetSeconds: 1800,
    failingChecks: ["CI / lint"],
    failureClass: "flaky",
    classificationBasis: "observed",
    status: "held",
    recordedAt: "2026-12-16T11:00:00.000Z",
    ...overrides,
  });

  test("lists newest-sequence grouped episodes sorted newest first with open and cleared ages", () => {
    const fixture = makeRetroDir("window-list");
    const nowMs = Date.parse("2026-12-16T12:00:00.000Z");
    const older = "2026-12-16T09:00:00.000Z";
    const newer = "2026-12-16T11:00:00.000Z";
    const records: MergeHeldLandingRecord[] = [
      heldRecord({
        changeRef: "GH-700",
        heldSince: newer,
        observedAt: newer,
        wakeQuestionId: "q-held-GH-700-eeeeeeeeeeee",
      }),
      heldRecord({
        changeRef: "GH-701",
        headSha: "f".repeat(40),
        heldSince: older,
        observedAt: older,
        failureClass: "own",
        failingChecks: ["CI / test"],
      }),
      heldRecord({
        changeRef: "GH-701",
        headSha: "f".repeat(40),
        heldSince: older,
        observedAt: older,
        ageMs: 123_000,
        failureClass: "own",
        failingChecks: ["CI / test"],
        status: "cleared",
        recordedAt: older,
      }),
    ];
    const report = reportRetro(
      reportDeps(fixture, {
        level: "window",
        nowMs,
        readHeldLandings: () => ({ ok: true, records }),
      }),
    );
    expect(report.ok).toBe(true);
    if (!report.ok || !("heldLandings" in report.data)) return;
    expect(report.data.heldLandings).toHaveLength(2);
    expect(report.data.heldLandingsOmitted).toBe(0);
    expect(report.data.heldLandings?.[0]).toEqual({
      ref: "GH-700",
      headSha: "e".repeat(40),
      heldSince: newer,
      ageMs: nowMs - Date.parse(newer),
      failureClass: "flaky",
      failingChecks: ["CI / lint"],
      status: "held",
      wakeQuestionId: "q-held-GH-700-eeeeeeeeeeee",
    });
    expect(report.data.heldLandings?.[1]).toEqual({
      ref: "GH-701",
      headSha: "f".repeat(40),
      heldSince: older,
      ageMs: 123_000,
      failureClass: "own",
      failingChecks: ["CI / test"],
      status: "cleared",
    });
    expect(Object.keys(report.data.heldLandings?.[1] ?? {})).not.toContain("wakeQuestionId");
  });

  test("caps the listing at the declared bound and reports omitted episodes", () => {
    const fixture = makeRetroDir("window-cap");
    const base = Date.parse("2026-12-16T00:00:00.000Z");
    const records: MergeHeldLandingRecord[] = Array.from({ length: 105 }, (_, index) => {
      const at = new Date(base + index * 1000).toISOString();
      return heldRecord({ changeRef: `GH-${String(800 + index)}`, heldSince: at, observedAt: at });
    });
    const report = reportRetro(
      reportDeps(fixture, {
        level: "window",
        nowMs: base + 200_000,
        readHeldLandings: () => ({ ok: true, records }),
      }),
    );
    expect(report.ok).toBe(true);
    if (!report.ok || !("heldLandings" in report.data)) return;
    expect(report.data.heldLandings).toHaveLength(RETRO_MAX_HELD_EPISODES);
    expect(report.data.heldLandings?.[0]?.ref).toBe("GH-904");
    expect(report.data.heldLandingsOmitted).toBe(5);
  });

  test("an unreadable held read yields empty listing, zero omitted and the unreadable evidence ref", () => {
    const fixture = makeRetroDir("window-unreadable");
    const report = reportRetro(
      reportDeps(fixture, {
        level: "window",
        nowMs: Date.parse("2026-12-16T12:00:00.000Z"),
        readHeldLandings: () => ({ ok: false, code: "state.store.torn" }),
      }),
    );
    expect(report.ok).toBe(true);
    if (!report.ok || !("heldLandings" in report.data)) return;
    expect(report.data.heldLandings).toEqual([]);
    expect(report.data.heldLandingsOmitted).toBe(0);
    expect(report.data.evidenceRefs).toContain("held-landings:unreadable");
    expect(Object.keys(report.data).sort()).toEqual([
      "evidenceRefs",
      "findings",
      "followThrough",
      "heldLandings",
      "heldLandingsOmitted",
      "landingShadow",
      "landingShadowCounts",
      "landingShadowOmitted",
      "level",
    ]);
  });
});
