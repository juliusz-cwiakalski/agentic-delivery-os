/**
 * TC-RETRO-035 / TC-RETRO-036 / TC-RETRO-037 / TC-RETRO-039 / TC-RETRO-040 —
 * the four-key report data, provenance resolution, follow-through read-fold,
 * null retro success, tamper handling, and scope selection.
 */
import { describe, expect, test } from "bun:test";
import {
  BLOCKER_ANSWER_PAYLOAD_SCHEMA,
  BLOCKER_QUESTION_PAYLOAD_SCHEMA,
  type BlockerAnswerRecord,
  type BlockerQuestionRecord,
  MERGE_HELD_LANDING_SCHEMA,
  MERGE_LANDING_DECISION_SCHEMA,
  MERGE_TRANSACTION_SCHEMA,
  MERGE_WAIVER_SCHEMA,
  type MergeHeldLandingRecord,
  type MergeLandingDecisionRecord,
  type MergeTransactionRecord,
  type MergeWaiverRecord,
  RETRO_CONTEXT_ABSENT_CODE,
  RETRO_MAX_HELD_EPISODES,
  RETRO_MAX_LANDING_SHADOWS,
  RETRO_PAYLOAD_SCHEMAS,
  type RetroContextAbsence,
  type RetroContextSessionTrace,
} from "../../packages/core/src/contracts/index";
import type { RetroLandingShadowEvidenceRead } from "../../packages/core/src/domain/retro";
import { collectRetro, reportRetro } from "../../packages/core/src/domain/retro";
import { readRetroRegistry, readRetroRuns } from "../../packages/core/src/state/index";
import {
  appendEvidence,
  auditOutcome,
  auditRecord,
  collectDeps,
  makeRetroDir,
  mutateContent,
  NOW_MS,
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

describe("GH-565 window report landing-shadow comparison listing", () => {
  const headOf = (digit: string): string => digit.repeat(40);
  const emptyEvidence = (): {
    decisions: MergeLandingDecisionRecord[];
    transactions: MergeTransactionRecord[];
    waivers: MergeWaiverRecord[];
    questions: BlockerQuestionRecord[];
    answers: BlockerAnswerRecord[];
    heldLandings: MergeHeldLandingRecord[];
  } => ({
    decisions: [],
    transactions: [],
    waivers: [],
    questions: [],
    answers: [],
    heldLandings: [],
  });
  const shadow = (input: {
    readonly ref: string;
    readonly headSha: string;
    readonly recordedAt: string;
    readonly landingClass?: MergeLandingDecisionRecord["class"];
    readonly action?: MergeLandingDecisionRecord["action"];
  }): MergeLandingDecisionRecord => ({
    schema: MERGE_LANDING_DECISION_SCHEMA,
    changeRef: input.ref,
    headSha: input.headSha,
    class: input.landingClass ?? "ready",
    action: input.action ?? "land",
    applied: false,
    engineOwned: false,
    verdict: {
      gateSet: { schemaVersion: "delivery.merge.gates.v1", ids: ["ci-green"] },
      verifiedAt: input.recordedAt,
      headSha: input.headSha,
      result: "verified",
    },
    recordedAt: input.recordedAt,
  });
  const transaction = (changeRef: string, recordedAt: string): MergeTransactionRecord => ({
    schema: MERGE_TRANSACTION_SCHEMA,
    changeRef,
    result: "merged",
    replayed: false,
    landing: { shaOnBase: true, requestState: "merged" },
    refresh: { attempts: 0, outcome: "not-attempted" },
    waiverRefs: [],
    postLanding: [],
    recordedAt,
  });
  const waiver = (changeRef: string, authorizedAt: string): MergeWaiverRecord => ({
    schema: MERGE_WAIVER_SCHEMA,
    changeRef,
    gateId: "owner-gate",
    gateClass: "owner-review",
    authorizer: "owner",
    authorizedAt,
  });
  const question = (
    id: string,
    ref: string,
    options: readonly string[],
    askedAt: string,
  ): BlockerQuestionRecord => ({
    schemaId: BLOCKER_QUESTION_PAYLOAD_SCHEMA,
    id,
    type: "decision-needed",
    audience: "owner",
    lane: "test",
    ref,
    question: "Question",
    options,
    askedAt,
  });
  const answer = (questionId: string, choice: string, answeredAt: string): BlockerAnswerRecord => ({
    schemaId: BLOCKER_ANSWER_PAYLOAD_SCHEMA,
    questionId,
    answeringAudience: "owner",
    choice,
    answeredAt,
    applied: false,
    laneResume: {
      mode: "boundary-note",
      sessionReentry: false,
      capabilitySource: "adapter-declared",
    },
  });
  const held = (
    changeRef: string,
    headSha: string,
    recordedAt: string,
  ): MergeHeldLandingRecord => ({
    schema: MERGE_HELD_LANDING_SCHEMA,
    changeRef,
    headSha,
    heldSince: recordedAt,
    observedAt: recordedAt,
    ageMs: 0,
    budgetSeconds: 1800,
    failingChecks: ["CI / test"],
    failureClass: "own",
    classificationBasis: "observed",
    status: "held",
    recordedAt,
  });
  const gateOptions = [
    "sign the owner gate",
    "waive with recorded reason",
    "bounce with resume prompt",
  ] as const;
  const heldOptions = [
    "resume lane with CI result",
    "waive with fix ticket as reference",
    "wait for named fix",
  ] as const;
  const windowWith = (
    label: string,
    evidence: RetroLandingShadowEvidenceRead,
  ): ReturnType<typeof reportRetro> => {
    const fixture = makeRetroDir(label);
    return reportRetro(
      reportDeps(fixture, {
        level: "window",
        nowMs: Date.parse("2026-12-16T12:00:00.000Z"),
        readHeldLandings: () => ({ ok: true, records: [] }),
        readLandingShadow: () => evidence,
      }),
    );
  };
  const listingOf = (
    outcome: ReturnType<typeof reportRetro>,
  ): {
    readonly data: Extract<
      NonNullable<ReturnType<typeof reportRetro> extends { ok: true; data: infer D } ? D : never>,
      { level: unknown }
    >;
    readonly entries: readonly Record<string, unknown>[];
  } => {
    if (!outcome.ok || !("landingShadow" in outcome.data)) {
      throw new Error("expected window landingShadow report data");
    }
    const data = outcome.data;
    return {
      data,
      entries: (data.landingShadow ?? []) as unknown as readonly Record<string, unknown>[],
    };
  };

  test("derives the closed ceoDecision for every gate and held choice with ref, head and precedence", () => {
    const evidence = emptyEvidence();
    const at = (minute: number): string =>
      new Date(Date.parse("2026-12-16T10:00:00.000Z") + minute * 60_000).toISOString();
    // Precedence: merged transaction before waiver, question and held record.
    evidence.decisions.push(shadow({ ref: "GH-1", headSha: headOf("1"), recordedAt: at(0) }));
    evidence.transactions.push(transaction("GH-1", at(1)));
    evidence.waivers.push(waiver("GH-1", at(1)));
    evidence.questions.push(question("q-landing-GH-1-111111111111", "GH-1", gateOptions, at(0)));
    evidence.answers.push(answer("q-landing-GH-1-111111111111", "sign the owner gate", at(1)));
    evidence.heldLandings.push(held("GH-1", headOf("1"), at(1)));
    // Waiver precedes questions and held records.
    evidence.decisions.push(shadow({ ref: "GH-2", headSha: headOf("2"), recordedAt: at(2) }));
    evidence.waivers.push(waiver("GH-2", at(2)));
    evidence.questions.push(question("q-landing-GH-2-222222222222", "GH-2", gateOptions, at(2)));
    evidence.answers.push(
      answer("q-landing-GH-2-222222222222", "bounce with resume prompt", at(3)),
    );
    evidence.heldLandings.push(held("GH-2", headOf("2"), at(3)));
    // Every q-landing choice.
    for (const [index, choice] of [
      ["3", "sign the owner gate"],
      ["4", "waive with recorded reason"],
      ["5", "bounce with resume prompt"],
    ] as const) {
      const ref = `GH-${index}`;
      const id = `q-landing-${ref}-${headOf(index).slice(0, 12)}`;
      evidence.decisions.push(shadow({ ref, headSha: headOf(index), recordedAt: at(4) }));
      evidence.questions.push(question(id, ref, gateOptions, at(4)));
      evidence.answers.push(answer(id, choice, at(5)));
    }
    // Every q-held choice.
    for (const [index, choice] of [
      ["6", "resume lane with CI result"],
      ["7", "waive with fix ticket as reference"],
      ["8", "wait for named fix"],
    ] as const) {
      const ref = `GH-${index}`;
      const id = `q-held-${ref}-${headOf(index).slice(0, 12)}`;
      evidence.decisions.push(shadow({ ref, headSha: headOf(index), recordedAt: at(5) }));
      evidence.questions.push(question(id, ref, heldOptions, at(5)));
      evidence.answers.push(answer(id, choice, at(6)));
    }
    // Held record when no earlier record matches.
    evidence.decisions.push(shadow({ ref: "GH-9", headSha: headOf("9"), recordedAt: at(6) }));
    evidence.heldLandings.push(held("GH-9", headOf("9"), at(7)));
    // Unknown choice falls through to the next precedence source (q-held).
    evidence.decisions.push(shadow({ ref: "GH-10", headSha: headOf("a"), recordedAt: at(7) }));
    const unknownGateId = "q-landing-GH-10-aaaaaaaaaaaa";
    const heldId = "q-held-GH-10-aaaaaaaaaaaa";
    evidence.questions.push(
      question(unknownGateId, "GH-10", gateOptions, at(7)),
      question(heldId, "GH-10", heldOptions, at(7)),
    );
    evidence.answers.push(
      answer(unknownGateId, "unknown choice", at(8)),
      answer(heldId, "wait for named fix", at(8)),
    );
    // Unknown choices with no fallthrough record yield unobserved.
    evidence.decisions.push(shadow({ ref: "GH-11", headSha: headOf("b"), recordedAt: at(8) }));
    const unknownOnlyId = "q-landing-GH-11-bbbbbbbbbbbb";
    evidence.questions.push(question(unknownOnlyId, "GH-11", gateOptions, at(8)));
    evidence.answers.push(answer(unknownOnlyId, "unknown choice", at(9)));
    // Head mismatch: a question for another head and held record for another
    // head do not match.
    evidence.decisions.push(shadow({ ref: "GH-12", headSha: headOf("c"), recordedAt: at(9) }));
    const otherHeadId = "q-landing-GH-12-dddddddddddd";
    evidence.questions.push(question(otherHeadId, "GH-12", gateOptions, at(9)));
    evidence.answers.push(answer(otherHeadId, "sign the owner gate", at(10)));
    evidence.heldLandings.push(held("GH-12", headOf("d"), at(10)));

    const outcome = windowWith("landing-shadow-precedence", {
      ok: true,
      ...evidence,
    });
    const { entries } = listingOf(outcome);
    const decisions = new Map(entries.map((entry) => [String(entry.ref), entry.ceoDecision]));
    expect(decisions.get("GH-1")).toBe("landed");
    expect(decisions.get("GH-2")).toBe("waived");
    expect(decisions.get("GH-3")).toBe("signed");
    expect(decisions.get("GH-4")).toBe("waived");
    expect(decisions.get("GH-5")).toBe("bounced");
    expect(decisions.get("GH-6")).toBe("bounced");
    expect(decisions.get("GH-7")).toBe("waived");
    expect(decisions.get("GH-8")).toBe("held");
    expect(decisions.get("GH-9")).toBe("held");
    expect(decisions.get("GH-10")).toBe("held");
    expect(decisions.get("GH-11")).toBe("unobserved");
    expect(decisions.get("GH-12")).toBe("unobserved");
  });

  test("ignores headless transaction and waiver records recorded before the shadow entry", () => {
    const evidence = emptyEvidence();
    const at = (minute: number): string =>
      new Date(Date.parse("2026-12-16T10:00:00.000Z") + minute * 60_000).toISOString();
    evidence.decisions.push(
      shadow({
        ref: "GH-20",
        headSha: headOf("2"),
        recordedAt: at(10),
        landingClass: "gate",
        action: "wake",
      }),
      shadow({
        ref: "GH-21",
        headSha: headOf("3"),
        recordedAt: at(10),
        landingClass: "gate",
        action: "wake",
      }),
    );
    evidence.transactions.push(transaction("GH-20", at(9)));
    evidence.waivers.push(waiver("GH-21", at(9)));
    const outcome = windowWith("landing-shadow-timestamp", { ok: true, ...evidence });
    const { entries } = listingOf(outcome);
    expect(entries.every((entry) => entry.ceoDecision === "unobserved")).toBe(true);
    expect(entries.every((entry) => entry.agreement === "unobserved")).toBe(true);
  });

  test("applies the closed agreement table across classes, actions and unobserved", () => {
    const evidence = emptyEvidence();
    const addChoice = (
      ref: string,
      digit: string,
      cls: MergeLandingDecisionRecord["class"],
      action: MergeLandingDecisionRecord["action"],
      choice?: string,
      heldRecord?: boolean,
      transactionRecord?: boolean,
    ): void => {
      evidence.decisions.push(
        shadow({
          ref,
          headSha: headOf(digit),
          recordedAt: "2026-12-16T10:00:00.000Z",
          landingClass: cls,
          action,
        }),
      );
      if (transactionRecord === true) {
        evidence.transactions.push(transaction(ref, "2026-12-16T10:01:00.000Z"));
      }
      if (heldRecord === true) {
        evidence.heldLandings.push(held(ref, headOf(digit), "2026-12-16T10:01:00.000Z"));
      }
      if (choice !== undefined) {
        const heldChoice = cls === "held";
        const id = `${heldChoice ? "q-held" : "q-landing"}-${ref}-${headOf(digit).slice(0, 12)}`;
        evidence.questions.push(
          question(id, ref, heldChoice ? heldOptions : gateOptions, "2026-12-16T10:00:00.000Z"),
        );
        evidence.answers.push(answer(id, choice, "2026-12-16T10:01:00.000Z"));
      }
    };
    // ready/land: agree only on landed.
    addChoice("GH-30", "1", "ready", "land", undefined, false, true);
    addChoice("GH-31", "2", "ready", "land", "sign the owner gate");
    addChoice("GH-32", "3", "ready", "land", undefined, true);
    // gate/wake: agree on signed/waived/bounced/landed, disagree on held.
    addChoice("GH-33", "4", "gate", "wake", "sign the owner gate");
    addChoice("GH-34", "5", "gate", "wake", "waive with recorded reason");
    addChoice("GH-35", "6", "gate", "wake", "bounce with resume prompt");
    addChoice("GH-36", "7", "gate", "wake", undefined, false, true);
    addChoice("GH-37", "8", "gate", "wake", undefined, true);
    // held/hold: agree only on held.
    addChoice("GH-38", "9", "held", "hold", undefined, true);
    addChoice("GH-39", "a", "held", "hold", undefined, false, true);
    addChoice("GH-40", "b", "held", "hold", "resume lane with CI result");
    // unobserved always yields unobserved, whichever class.
    addChoice("GH-41", "c", "ready", "land");
    addChoice("GH-42", "d", "gate", "wake");
    addChoice("GH-43", "e", "held", "hold");

    const outcome = windowWith("landing-shadow-agreement", { ok: true, ...evidence });
    const { data, entries } = listingOf(outcome);
    const byRef = new Map(entries.map((entry) => [String(entry.ref), entry]));
    const expected: readonly (readonly [string, string])[] = [
      ["GH-30", "agree"],
      ["GH-31", "disagree"],
      ["GH-32", "disagree"],
      ["GH-33", "agree"],
      ["GH-34", "agree"],
      ["GH-35", "agree"],
      ["GH-36", "agree"],
      ["GH-37", "disagree"],
      ["GH-38", "agree"],
      ["GH-39", "disagree"],
      ["GH-40", "disagree"],
      ["GH-41", "unobserved"],
      ["GH-42", "unobserved"],
      ["GH-43", "unobserved"],
    ];
    for (const [ref, agreement] of expected) {
      expect(byRef.get(ref)?.agreement, ref).toBe(agreement);
    }
    expect(data.landingShadowCounts).toEqual({
      agree: 6,
      disagree: 5,
      unobserved: 3,
    });
    expect(data.landingShadowOmitted).toBe(0);
  });

  test("caps the listing at RETRO_MAX_LANDING_SHADOWS newest by recordedAt then ref and reports omitted", () => {
    const evidence = emptyEvidence();
    const base = Date.parse("2026-12-16T00:00:00.000Z");
    for (let index = 0; index < 105; index += 1) {
      const at = new Date(base + index * 1000).toISOString();
      evidence.decisions.push(
        shadow({
          ref: `GH-${String(800 + index)}`,
          headSha: headOf(index % 10 === 0 ? "a" : "b"),
          recordedAt: at,
        }),
      );
    }
    const outcome = windowWith("landing-shadow-cap", { ok: true, ...evidence });
    const { data, entries } = listingOf(outcome);
    expect(entries).toHaveLength(RETRO_MAX_LANDING_SHADOWS);
    expect(data.landingShadowOmitted).toBe(5);
    expect(entries[0]?.ref).toBe("GH-904");
    expect(entries.at(-1)?.ref).toBe("GH-805");

    const tieEvidence = emptyEvidence();
    const tieAt = "2026-12-16T09:00:00.000Z";
    tieEvidence.decisions.push(
      shadow({ ref: "GH-B", headSha: headOf("b"), recordedAt: tieAt }),
      shadow({ ref: "GH-A", headSha: headOf("a"), recordedAt: tieAt }),
    );
    const tieOutcome = windowWith("landing-shadow-tie", { ok: true, ...tieEvidence });
    expect(listingOf(tieOutcome).entries.map((entry) => entry.ref)).toEqual(["GH-A", "GH-B"]);
  });

  test("empty read yields empty listing, zero omitted and zero counts", () => {
    const outcome = windowWith("landing-shadow-empty", { ok: true, ...emptyEvidence() });
    const { data, entries } = listingOf(outcome);
    expect(entries).toEqual([]);
    expect(data.landingShadowOmitted).toBe(0);
    expect(data.landingShadowCounts).toEqual({ agree: 0, disagree: 0, unobserved: 0 });
    expect(data.evidenceRefs).not.toContain("landing-shadow:unreadable");
  });

  test("a failed or torn read yields empty listing, zero omitted, zero counts and the unreadable evidence ref", () => {
    const outcome = windowWith("landing-shadow-unreadable", {
      ok: false,
      code: "state.store.torn",
    });
    const { data, entries } = listingOf(outcome);
    expect(entries).toEqual([]);
    expect(data.landingShadowOmitted).toBe(0);
    expect(data.landingShadowCounts).toEqual({ agree: 0, disagree: 0, unobserved: 0 });
    expect(data.evidenceRefs).toContain("landing-shadow:unreadable");
    expect(data.evidenceRefs).not.toContain("held-landings:unreadable");
  });
});

/* ---------------------------------------------------------------------- */
/* GH-556: context report fold and window aggregation                     */
/* ---------------------------------------------------------------------- */

const ctxSession = (
  overrides: Partial<RetroContextSessionTrace> = {},
): RetroContextSessionTrace => ({
  sessionId: "session-root",
  harness: "opencode",
  agent: "pm",
  model: "model-a",
  sessionStartedAt: NOW_MS - 1000,
  turns: 5,
  firstWriteTurn: null,
  readsTotal: 0,
  reads: [],
  readPathsOmitted: 0,
  searches: 0,
  unclassified: 0,
  trackerReads: [],
  edits: [],
  tools: [],
  ...overrides,
});

const collectContextFixture = (
  label: string,
  ref: string,
  sessions: readonly RetroContextSessionTrace[],
  absences: readonly RetroContextAbsence[] = [],
): RetroFixture => {
  const fixture = makeRetroDir(label);
  fixture.scriptDeliveryChanges([change(ref, "2026-11-06T12:00:00Z")]);
  baseSources(fixture, ref);
  fixture.scriptContext(ref, { ok: true, value: { sessions, absences } });
  const collected = collectRetro(collectDeps(fixture, { target: ref }));
  if (!collected.ok) throw new Error(collected.error.code);
  return fixture;
};

const reportDataOf = (fixture: RetroFixture, overrides: Parameters<typeof reportDeps>[1] = {}) => {
  const report = reportRetro(reportDeps(fixture, overrides));
  if (!report.ok) throw new Error(report.error.code);
  if (!("findings" in report.data)) throw new Error("expected report data");
  return report.data;
};

const REPO_RETRO = "packages/core/src/domain/retro.ts";
const DOC_RETRO = "doc/spec/features/feature-retro-pipeline.md";
const CFG_CONFIG = ".jaiship/config.yaml";
const REPO_OTHER = "packages/core/src/domain/other.ts";
const REPO_EDGE = "packages/cli/src/edge.ts";

describe("GH-556 TC-08 change-level context report", () => {
  test("role rows fold root and delegate roles with deterministic math, top paths, edits, repeats and absences", () => {
    const fixture = collectContextFixture(
      "report-context-math",
      "GH-232",
      [
        ctxSession({
          sessionId: "pm-zero",
          agent: "pm",
          sessionStartedAt: null,
          firstWriteTurn: 9,
          readsTotal: 4,
          reads: [
            { pathClass: "repository-file", path: REPO_RETRO, count: 1 },
            { pathClass: "documentation", path: DOC_RETRO, count: 1 },
            { pathClass: "repository-file", path: REPO_OTHER, count: 2 },
          ],
        }),
        ctxSession({
          sessionId: "pm-a",
          agent: "pm",
          sessionStartedAt: NOW_MS - 5000,
          firstWriteTurn: null,
          readsTotal: 6,
          reads: [
            { pathClass: "repository-file", path: REPO_RETRO, count: 1 },
            { pathClass: "configuration", path: CFG_CONFIG, count: 2 },
            { pathClass: "outside-declared-directories", count: 3 },
          ],
          searches: 1,
          edits: [{ pathClass: "configuration", path: CFG_CONFIG, added: 1, removed: 2 }],
        }),
        ctxSession({
          sessionId: "pm-b",
          agent: "pm",
          sessionStartedAt: NOW_MS - 2000,
          firstWriteTurn: 3,
          readsTotal: 10,
          reads: [
            { pathClass: "repository-file", path: REPO_RETRO, count: 2 },
            { pathClass: "documentation", path: DOC_RETRO, count: 3 },
            { pathClass: "outside-declared-directories", count: 5 },
          ],
          searches: 2,
          edits: [
            { pathClass: "repository-file", path: REPO_RETRO, added: 3, removed: 1 },
            { pathClass: "outside-declared-directories", added: 2, removed: 2 },
          ],
        }),
        ctxSession({
          sessionId: "coder-1",
          agent: "coder",
          firstWriteTurn: null,
          readsTotal: 0,
          searches: 0,
        }),
        ctxSession({
          sessionId: "ca-1",
          agent: "contract-author",
          firstWriteTurn: null,
          readsTotal: 0,
          searches: 0,
        }),
        ctxSession({
          sessionId: "rr-1",
          agent: "readiness-reviewer",
          firstWriteTurn: 4,
          readsTotal: 121,
          reads: [
            ...(["a", "b", "c", "d", "e", "f"] as const).map((name, index) => ({
              pathClass: "repository-file" as const,
              path: `packages/core/src/${name}.ts`,
              count: 6 - index,
            })),
            { pathClass: "outside-declared-directories", count: 100 },
          ],
          searches: 1,
        }),
      ],
      [
        { reason: "no-tool-source", harness: "claude-code", sessions: 2 },
        { reason: "no-readable-store", harness: "claude-code", sessions: 1 },
      ],
    );
    const registry = readRetroRegistry(fixture.store);
    if (!registry.ok) throw new Error(registry.error.code);
    const runs = readRetroRuns(registry.value);
    const runId = runs[runs.length - 1]?.runId;
    if (runId === undefined) throw new Error("missing run");
    const appended = appendEvidence(fixture, {
      source: "context-trace",
      payloadSchemaId: RETRO_PAYLOAD_SCHEMAS.contextTraceAbsent,
      payloadRefs: [
        `run:${runId}`,
        "context:state:absent",
        `context:code:${RETRO_CONTEXT_ABSENT_CODE}`,
        "context:reason:no-tool-source",
        "context:harness:claude-code",
        "context:sessions:3",
      ],
    });

    const data = reportDataOf(fixture);
    expect(data.context).toBeDefined();
    const context = data.context;
    if (context === undefined) return;
    expect(context.changes).toBeUndefined();
    expect(context.roles.map((role) => role.role)).toEqual([
      "coder",
      "contract-author",
      "pm",
      "readiness-reviewer",
    ]);

    const pm = context.roles.find((role) => role.role === "pm");
    expect(pm).toEqual({
      role: "pm",
      sessions: 3,
      turnsBeforeFirstWrite: 2,
      mostReadPaths: [
        { pathClass: "documentation", path: DOC_RETRO, count: 4 },
        { pathClass: "repository-file", path: REPO_RETRO, count: 4 },
        { pathClass: "configuration", path: CFG_CONFIG, count: 2 },
        { pathClass: "repository-file", path: REPO_OTHER, count: 2 },
      ],
      readsTotal: 20,
      searches: 3,
      searchShare: 0.1304,
      edits: [
        { pathClass: "configuration", path: CFG_CONFIG, added: 1, removed: 2 },
        { pathClass: "outside-declared-directories", added: 2, removed: 2 },
        { pathClass: "repository-file", path: REPO_RETRO, added: 3, removed: 1 },
      ],
      repeatSessions: 2,
      repeatSessionReads: 16,
      alreadyReadReads: 6,
      alreadyReadShare: 0.375,
      bundleComparison: "unavailable",
      unservedPaths: [],
    });

    const reviewer = context.roles.find((role) => role.role === "readiness-reviewer");
    expect(reviewer).toMatchObject({
      sessions: 1,
      turnsBeforeFirstWrite: 3,
      readsTotal: 121,
      searches: 1,
      searchShare: 0.0082,
      repeatSessions: 0,
      repeatSessionReads: 0,
      alreadyReadReads: 0,
      alreadyReadShare: 0,
      edits: [],
    });
    expect(reviewer?.mostReadPaths).toEqual([
      { pathClass: "repository-file", path: "packages/core/src/a.ts", count: 6 },
      { pathClass: "repository-file", path: "packages/core/src/b.ts", count: 5 },
      { pathClass: "repository-file", path: "packages/core/src/c.ts", count: 4 },
      { pathClass: "repository-file", path: "packages/core/src/d.ts", count: 3 },
      { pathClass: "repository-file", path: "packages/core/src/e.ts", count: 2 },
    ]);

    const coder = context.roles.find((role) => role.role === "coder");
    expect(coder).toMatchObject({
      sessions: 1,
      turnsBeforeFirstWrite: null,
      readsTotal: 0,
      searches: 0,
      searchShare: 0,
      alreadyReadReads: 0,
      alreadyReadShare: 0,
      bundleComparison: "unavailable",
      unservedPaths: [],
    });
    const author = context.roles.find((role) => role.role === "contract-author");
    expect(author).toMatchObject({
      sessions: 1,
      turnsBeforeFirstWrite: null,
      readsTotal: 0,
      searches: 0,
      searchShare: 0,
      bundleComparison: "unavailable",
    });

    expect(context.absent).toEqual([
      {
        state: "absent",
        code: RETRO_CONTEXT_ABSENT_CODE,
        reason: "no-readable-store",
        harness: "claude-code",
        sessions: 1,
      },
      {
        state: "absent",
        code: RETRO_CONTEXT_ABSENT_CODE,
        reason: "no-tool-source",
        harness: "claude-code",
        sessions: 5,
      },
    ]);

    const sidecar = fixture.sidecar.read();
    if (!sidecar.ok) throw new Error(sidecar.error.code);
    const contextRecords = sidecar.value.records.filter(
      (record) =>
        record.payloadSchemaId === RETRO_PAYLOAD_SCHEMAS.contextTrace ||
        record.payloadSchemaId === RETRO_PAYLOAD_SCHEMAS.contextTraceAbsent,
    );
    expect(contextRecords.length).toBeGreaterThan(0);
    for (const record of contextRecords) expect(data.evidenceRefs).toContain(record.traceId);
    expect(data.evidenceRefs).toContain(appended.traceId);
  });

  test("bundle comparison matches exact, folder-prefix and glob paths and reports unavailable cases", () => {
    const fixture = collectContextFixture("report-context-bundle", "GH-232", [
      ctxSession({
        sessionId: "rr-bundle",
        agent: "readiness-reviewer",
        readsTotal: 114,
        reads: [
          { pathClass: "repository-file", path: REPO_RETRO, count: 5 },
          { pathClass: "documentation", path: DOC_RETRO, count: 4 },
          { pathClass: "repository-file", path: "docs/guide/context.md", count: 3 },
          { pathClass: "repository-file", path: "src/zeta.ts", count: 2 },
          { pathClass: "repository-file", path: "src/alpha.ts", count: 1 },
          { pathClass: "outside-declared-directories", count: 99 },
        ],
      }),
    ]);
    const available = reportDataOf(fixture, {
      readContextBundlePaths: (changeRef, role) =>
        changeRef === "GH-232" && role === "readiness-reviewer"
          ? [REPO_RETRO, "doc/", "docs/**/*.md"]
          : undefined,
    });
    expect(available.context?.roles[0]).toMatchObject({
      role: "readiness-reviewer",
      bundleComparison: "available",
      unservedPaths: ["src/alpha.ts", "src/zeta.ts"],
    });

    const undefinedBundle = reportDataOf(fixture, {
      readContextBundlePaths: () => undefined,
    });
    expect(undefinedBundle.context?.roles[0]).toMatchObject({
      bundleComparison: "unavailable",
      unservedPaths: [],
    });

    const absentSeam = reportDataOf(fixture);
    expect(absentSeam.context?.roles[0]).toMatchObject({
      bundleComparison: "unavailable",
      unservedPaths: [],
    });

    const unattributed = collectContextFixture("report-context-bundle-unattributed", "GH-232", [
      ctxSession({
        sessionId: "ghost",
        agent: "ghost-agent",
        model: "",
        readsTotal: 1,
        reads: [{ pathClass: "repository-file", path: REPO_RETRO, count: 1 }],
      }),
    ]);
    const calls: string[] = [];
    const unattributedData = reportDataOf(unattributed, {
      readContextBundlePaths: (_changeRef, role) => {
        calls.push(role);
        return [REPO_RETRO];
      },
    });
    expect(unattributedData.context?.roles[0]).toMatchObject({
      role: "unattributed",
      bundleComparison: "unavailable",
      unservedPaths: [],
    });
    expect(calls).toEqual([]);
  });

  test("production role mapping resolves readiness-reviewer to pre-code-reader mandatory sections and rejects unmapped roles", async () => {
    const { retroContextBundlePathsForRole } = await import("../../packages/cli/src/edge");
    const source = {
      goal: { docs: ["doc/spec/a.md", "doc/goal-only.md"] },
      facts: [
        {
          check: {
            kind: "read",
            target: "packages/core/src/contracts/retro.ts#RETRO_EVIDENCE_SOURCES",
          },
        },
        {
          check: {
            kind: "read",
            target: [
              "packages/cli/src/production.ts#createProductionComposer",
              "tests/structure/retro-imports.test.ts",
            ],
          },
        },
        { check: { kind: "command", target: "bun test" } },
        { check: { kind: "version", target: "1.0.0" } },
      ],
      proofs: {
        tests: [{ path: "tests/behaviour/retro-report.test.ts" }, { path: "doc/spec/a.md" }],
      },
      work: {
        phases: [
          {
            paths: [
              { path: "packages/core/src/domain/retro.ts" },
              { path: "tests/behaviour/retro-report.test.ts" },
            ],
            steps: [
              {
                paths: [
                  { path: "packages/cli/src/edge.ts" },
                  { path: "packages/core/src/domain/retro.ts" },
                ],
              },
              {},
            ],
          },
        ],
      },
    };
    const expectedReviewer = [
      "doc/goal-only.md",
      "doc/spec/a.md",
      "packages/cli/src/edge.ts",
      "packages/cli/src/production.ts",
      "packages/core/src/contracts/retro.ts",
      "packages/core/src/domain/retro.ts",
      "tests/behaviour/retro-report.test.ts",
      "tests/structure/retro-imports.test.ts",
    ];
    expect(retroContextBundlePathsForRole(source, "readiness-reviewer")).toEqual(expectedReviewer);
    expect(retroContextBundlePathsForRole(source, "pre-code-reader")).toEqual(expectedReviewer);
    expect(retroContextBundlePathsForRole(source, "coder")).toEqual([
      "doc/goal-only.md",
      "doc/spec/a.md",
      "packages/cli/src/edge.ts",
      "packages/core/src/domain/retro.ts",
      "tests/behaviour/retro-report.test.ts",
    ]);
    expect(retroContextBundlePathsForRole(source, "pm")).toEqual([]);
    expect(retroContextBundlePathsForRole(source, "doc-syncer")).toEqual([
      "doc/goal-only.md",
      "doc/spec/a.md",
    ]);
    for (const role of [
      "fixer",
      "toolsmith",
      "ceo",
      "decision-advisor",
      "committer",
      "editor",
      "bootstrapper",
      "unattributed",
    ]) {
      expect(retroContextBundlePathsForRole(source, role), role).toBeUndefined();
    }
    expect(
      retroContextBundlePathsForRole({ ...source, goal: { docs: "none" } }, "readiness-reviewer"),
    ).not.toContain("doc/goal-only.md");
  });

  test("window report aggregates latest collect runs per scope additively and preserves the delivered window keys when absent", () => {
    const fixture = makeRetroDir("report-context-window");
    fixture.scriptDeliveryChanges([
      change("GH-232", "2026-11-06T10:00:00Z"),
      change("GH-556", "2026-11-06T12:00:00Z"),
    ]);
    baseSources(fixture, "GH-232");
    fixture.scriptContext("GH-232", {
      ok: true,
      value: {
        sessions: [
          ctxSession({
            sessionId: "pm-1",
            agent: "pm",
            sessionStartedAt: NOW_MS - 3000,
            firstWriteTurn: 4,
            readsTotal: 10,
            reads: [
              { pathClass: "repository-file", path: REPO_RETRO, count: 3 },
              { pathClass: "documentation", path: DOC_RETRO, count: 2 },
              { pathClass: "outside-declared-directories", count: 5 },
            ],
            searches: 2,
            edits: [
              { pathClass: "repository-file", path: REPO_RETRO, added: 2, removed: 1 },
              { pathClass: "outside-declared-directories", added: 1, removed: 1 },
            ],
          }),
          ctxSession({
            sessionId: "pm-2",
            agent: "pm",
            sessionStartedAt: NOW_MS - 2000,
            firstWriteTurn: null,
            readsTotal: 6,
            reads: [
              { pathClass: "repository-file", path: REPO_RETRO, count: 1 },
              { pathClass: "configuration", path: CFG_CONFIG, count: 5 },
            ],
            searches: 1,
            edits: [{ pathClass: "configuration", path: CFG_CONFIG, added: 1, removed: 0 }],
          }),
          ctxSession({
            sessionId: "rr-1",
            agent: "readiness-reviewer",
            sessionStartedAt: NOW_MS - 2500,
            firstWriteTurn: 2,
            readsTotal: 4,
            reads: [{ pathClass: "documentation", path: DOC_RETRO, count: 4 }],
            searches: 1,
          }),
        ],
        absences: [{ reason: "no-tool-source", harness: "claude-code", sessions: 2 }],
      },
    });
    expect(collectRetro(collectDeps(fixture, { target: "GH-232" })).ok).toBe(true);

    baseSources(fixture, "GH-556");
    fixture.scriptContext("GH-556", {
      ok: true,
      value: {
        sessions: [
          ctxSession({
            sessionId: "pm-3",
            agent: "pm",
            sessionStartedAt: NOW_MS - 5000,
            firstWriteTurn: 2,
            readsTotal: 8,
            reads: [
              { pathClass: "repository-file", path: REPO_RETRO, count: 2 },
              { pathClass: "documentation", path: DOC_RETRO, count: 1 },
              { pathClass: "repository-file", path: REPO_EDGE, count: 5 },
            ],
            searches: 3,
            edits: [{ pathClass: "repository-file", path: REPO_RETRO, added: 1, removed: 2 }],
          }),
          ctxSession({
            sessionId: "pm-4",
            agent: "pm",
            sessionStartedAt: NOW_MS - 4000,
            firstWriteTurn: 3,
            readsTotal: 4,
            reads: [
              { pathClass: "repository-file", path: REPO_RETRO, count: 2 },
              { pathClass: "documentation", path: DOC_RETRO, count: 2 },
            ],
            searches: 0,
            edits: [{ pathClass: "documentation", path: DOC_RETRO, added: 1, removed: 0 }],
          }),
          ctxSession({
            sessionId: "rr-2",
            agent: "readiness-reviewer",
            sessionStartedAt: NOW_MS - 5500,
            firstWriteTurn: null,
            readsTotal: 2,
            reads: [
              { pathClass: "documentation", path: DOC_RETRO, count: 1 },
              { pathClass: "repository-file", path: "src/extra.ts", count: 1 },
            ],
            searches: 0,
          }),
          ctxSession({
            sessionId: "ca-1",
            agent: "contract-author",
            sessionStartedAt: NOW_MS - 6000,
            firstWriteTurn: null,
            readsTotal: 0,
            searches: 0,
          }),
        ],
        absences: [
          { reason: "no-readable-store", harness: "claude-code", sessions: 1 },
          { reason: "no-tool-source", harness: "claude-code", sessions: 1 },
        ],
      },
    });
    expect(collectRetro(collectDeps(fixture, { target: "GH-556" })).ok).toBe(true);

    const seamCalls: string[] = [];
    const data = reportDataOf(fixture, {
      level: "window",
      nowMs: NOW_MS,
      readHeldLandings: () => ({ ok: true, records: [] }),
      readContextBundlePaths: (changeRef, role) => {
        seamCalls.push(`${changeRef}:${role}`);
        if (role === "readiness-reviewer") return ["doc/"];
        if (role === "pm") return changeRef === "GH-232" ? ["packages/"] : undefined;
        if (role === "contract-author") return ["packages/core/"];
        return undefined;
      },
    });
    expect(data).toMatchObject({
      level: "window",
      findings: [],
      followThrough: [],
      heldLandings: [],
      heldLandingsOmitted: 0,
    });
    const context = data.context;
    expect(context).toBeDefined();
    if (context === undefined) return;
    expect(context.changes).toEqual(["GH-232", "GH-556"]);
    expect(context.roles.map((role) => role.role)).toEqual([
      "contract-author",
      "pm",
      "readiness-reviewer",
    ]);
    expect(context.roles.find((role) => role.role === "pm")).toEqual({
      role: "pm",
      sessions: 4,
      turnsBeforeFirstWrite: 1,
      mostReadPaths: [
        { pathClass: "repository-file", path: REPO_RETRO, count: 8 },
        { pathClass: "configuration", path: CFG_CONFIG, count: 5 },
        { pathClass: "documentation", path: DOC_RETRO, count: 5 },
        { pathClass: "repository-file", path: REPO_EDGE, count: 5 },
      ],
      readsTotal: 28,
      searches: 6,
      searchShare: 0.1765,
      edits: [
        { pathClass: "configuration", path: CFG_CONFIG, added: 1, removed: 0 },
        { pathClass: "documentation", path: DOC_RETRO, added: 1, removed: 0 },
        { pathClass: "outside-declared-directories", added: 1, removed: 1 },
        { pathClass: "repository-file", path: REPO_RETRO, added: 3, removed: 3 },
      ],
      repeatSessions: 2,
      repeatSessionReads: 10,
      alreadyReadReads: 5,
      alreadyReadShare: 0.5,
      bundleComparison: "unavailable",
      unservedPaths: [],
    });
    expect(context.roles.find((role) => role.role === "readiness-reviewer")).toEqual({
      role: "readiness-reviewer",
      sessions: 2,
      turnsBeforeFirstWrite: 1,
      mostReadPaths: [
        { pathClass: "documentation", path: DOC_RETRO, count: 5 },
        { pathClass: "repository-file", path: "src/extra.ts", count: 1 },
      ],
      readsTotal: 6,
      searches: 1,
      searchShare: 0.1429,
      edits: [],
      repeatSessions: 0,
      repeatSessionReads: 0,
      alreadyReadReads: 0,
      alreadyReadShare: 0,
      bundleComparison: "available",
      unservedPaths: ["src/extra.ts"],
    });
    expect(context.roles.find((role) => role.role === "contract-author")).toMatchObject({
      sessions: 1,
      turnsBeforeFirstWrite: null,
      mostReadPaths: [],
      readsTotal: 0,
      searches: 0,
      searchShare: 0,
      edits: [],
      repeatSessions: 0,
      repeatSessionReads: 0,
      alreadyReadReads: 0,
      alreadyReadShare: 0,
      bundleComparison: "available",
      unservedPaths: [],
    });
    expect(context.absent).toEqual([
      {
        state: "absent",
        code: RETRO_CONTEXT_ABSENT_CODE,
        reason: "no-readable-store",
        harness: "claude-code",
        sessions: 1,
      },
      {
        state: "absent",
        code: RETRO_CONTEXT_ABSENT_CODE,
        reason: "no-tool-source",
        harness: "claude-code",
        sessions: 3,
      },
    ]);
    expect(seamCalls).toContain("GH-232:pm");
    expect(seamCalls).toContain("GH-556:pm");

    const sidecar = fixture.sidecar.read();
    if (!sidecar.ok) throw new Error(sidecar.error.code);
    const contextTraceIds = sidecar.value.records
      .filter(
        (record) =>
          record.payloadSchemaId === RETRO_PAYLOAD_SCHEMAS.contextTrace ||
          record.payloadSchemaId === RETRO_PAYLOAD_SCHEMAS.contextTraceAbsent,
      )
      .map((record) => record.traceId);
    expect(contextTraceIds.length).toBeGreaterThan(0);
    expect(data.evidenceRefs).toEqual(["landing-shadow:unreadable", ...contextTraceIds]);

    const omitted = makeRetroDir("report-context-window-omitted");
    omitted.scriptDeliveryChanges([change("GH-232", "2026-11-06T10:00:00Z")]);
    baseSources(omitted, "GH-232");
    expect(collectRetro(collectDeps(omitted)).ok).toBe(true);
    const omittedData = reportDataOf(omitted, {
      level: "window",
      nowMs: NOW_MS,
      readHeldLandings: () => ({ ok: true, records: [] }),
    });
    expect(Object.keys(omittedData).sort()).toEqual([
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
    expect(Object.hasOwn(omittedData, "context")).toBe(false);
  });

  test("window report fails classified on tampered sidecar and malformed sidecar or registry", () => {
    const tampered = collectContextFixture("report-context-window-tamper", "GH-232", [
      ctxSession({
        sessionId: "s-1",
        readsTotal: 1,
        reads: [{ pathClass: "repository-file", path: REPO_RETRO, count: 1 }],
      }),
    ]);
    mutateContent(tampered, 1, (record) => {
      record.payloadRefs = ["run:tampered"];
    });
    const tamperedReport = reportRetro(
      reportDeps(tampered, {
        level: "window",
        nowMs: NOW_MS,
        readHeldLandings: () => ({ ok: true, records: [] }),
      }),
    );
    expect(tamperedReport.ok).toBe(false);
    if (!tamperedReport.ok) {
      expect(tamperedReport.error.code).toBe("retro.evidence.tamper-flagged");
    }

    const malformed = collectContextFixture("report-context-window-malformed", "GH-232", [
      ctxSession({
        sessionId: "s-1",
        readsTotal: 1,
        reads: [{ pathClass: "repository-file", path: REPO_RETRO, count: 1 }],
      }),
    ]);
    mutateContent(malformed, 1, (record) => {
      delete record.traceId;
    });
    const malformedReport = reportRetro(
      reportDeps(malformed, {
        level: "window",
        nowMs: NOW_MS,
        readHeldLandings: () => ({ ok: true, records: [] }),
      }),
    );
    expect(malformedReport.ok).toBe(false);
    if (!malformedReport.ok) {
      expect(malformedReport.error.code).toBe("retro.evidence.malformed-entry");
    }

    const registryMalformed = collectContextFixture("report-context-window-registry", "GH-232", [
      ctxSession({
        sessionId: "s-1",
        readsTotal: 1,
        reads: [{ pathClass: "repository-file", path: REPO_RETRO, count: 1 }],
      }),
    ]);
    const base = reportDeps(registryMalformed);
    const registryRead = base.registry.read();
    if (!registryRead.ok) throw new Error(registryRead.error.code);
    const registryReport = reportRetro({
      ...base,
      level: "window",
      nowMs: NOW_MS,
      readHeldLandings: () => ({ ok: true, records: [] }),
      registry: {
        ...base.registry,
        read: () => ({
          ok: true,
          value: { ...registryRead.value, malformed: [{ position: 1 }] },
        }),
      },
    });
    expect(registryReport.ok).toBe(false);
    if (!registryReport.ok) {
      expect(registryReport.error.code).toBe("retro.evidence.malformed-entry");
    }
  });
});
