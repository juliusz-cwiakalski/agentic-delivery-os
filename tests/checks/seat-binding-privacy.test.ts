/**
 * GH-422 F-5/F-6, DEC-12, NFR-5, NG-10 — zero account, credential, prompt or
 * transcript content on the record, the surfaces and the evidence files
 * (TC-SEATB-VIEW-004).
 *
 * The scanner is one implementation over the five planted classes, so "zero
 * findings" on the delivered files is a measurement and not a blind pass: the
 * non-vacuity arm plants one value per class and requires all five to be
 * reported.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createBunSqliteStoreOpener } from "../../packages/adapters/src/harness/index";
import { createOpencodeSeatProjection } from "../../packages/adapters/src/harness/telemetry-opencode";
import { renderDispatchStatusText } from "../../packages/cli/src/output/dispatch-text";
import { isDispatchSeatBindingPayload } from "../../packages/core/src/app/dispatch-ledger";
import {
  compareSeatBinding,
  laneSeatFacts,
  seatBindingVerificationView,
} from "../../packages/core/src/app/dispatch-seat-binding";
import { boundedLaneSeats } from "../../packages/core/src/contracts/dispatch";
import { buildStatusData } from "../../packages/core/src/domain/dispatch-operator-view";
import { foldLanes, renderLanesHuman } from "../../packages/core/src/domain/queue-lanes";
import { computeQueueSchedule } from "../../packages/core/src/domain/queue-precedence";
import { resolveSeatBindingSet } from "../../packages/core/src/provider/seat-binding";
import { buildOpencodeStore } from "../fixtures/harness/opencode-store/build";
import { laneData, laneFacts } from "../fixtures/queue/lanes/harness";
import { NAME_PREFIX, readProfiles } from "../fixtures/seat-binding/binding-set";

const ROOT = process.cwd();
const CHANGE_FOLDER = "doc/changes/2026-12/2026-12-01--GH-422--seat-model-binding";

/** The five planted classes the disclosure rule forbids. */
export const FORBIDDEN_CLASSES = [
  "transcript",
  "cost",
  "token",
  "credential-shaped",
  "prompt-text",
] as const;

export type ForbiddenClass = (typeof FORBIDDEN_CLASSES)[number];

/** Canaries and shapes, one or more per class, shared by every arm of this suite. */
const CLASS_PATTERNS: Readonly<Record<ForbiddenClass, readonly RegExp[]>> = {
  transcript: [/PRIVACY-CANARY-transcript-body/i, /BEGIN (?:TRANSCRIPT|SESSION LOG)/i],
  cost: [
    /\b(?:cost|price|balance|quota)[a-z_-]*\b[^\n0-9]{0,16}\d/i,
    /\$\s?\d/,
    /\b(?:cost|price|balance|quota)[a-z_-]*\s*[:=]\s*\d/i,
  ],
  token: [/\btokens?(?:_[a-z]+)?\b[^\n0-9]{0,16}\d/i, /\btokens?_(?:input|output)\b/i],
  "credential-shaped": [
    /ghp_[A-Za-z0-9]{20,}/,
    /sk-[A-Za-z0-9]{20,}/,
    /AKIA[0-9A-Z]{16}/,
    /xox[bap]-[A-Za-z0-9-]{10,}/,
    /-----BEGIN (?:RSA|OPENSSH|EC|DSA) PRIVATE KEY-----/,
  ],
  "prompt-text": [/PRIVACY-CANARY-prompt-text/i, /\bPRIVACY-CANARY-prompt\b/i],
};

/** The account-figure shape: a figure word adjacent to a number, or a money amount. */
const ACCOUNT_FIGURE_SHAPES: readonly RegExp[] = [
  /\b(?:cost|tokens?|balance|quota|price)[a-z_-]*\b[^\n0-9]{0,12}\d/i,
  /\d[^\n]{0,6}%/,
  /\$\s?\d/,
];

/** Every forbidden class this text carries, in declaration order. */
export const classesIn = (text: string): readonly ForbiddenClass[] =>
  FORBIDDEN_CLASSES.filter((name) => CLASS_PATTERNS[name].some((pattern) => pattern.test(text)));

/** Whether the text carries an account-figure shape. */
export const hasAccountFigure = (text: string): boolean =>
  ACCOUNT_FIGURE_SHAPES.some((pattern) => pattern.test(text));

/** Whether the text carries an absolute user path (never allowed in evidence). */
export const hasAbsoluteUserPath = (text: string): boolean => /\/(?:home|Users)\//.test(text);

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

describe("TC-SEATB-VIEW-004 privacy scan: the evidence files", () => {
  const evidenceFiles = [
    `${CHANGE_FOLDER}/substitution-probe.md`,
    // GH-422 TC-SEATB-EVID-002: the reference-host pivot's evidence.
    `${CHANGE_FOLDER}/reference-host-pivot.md`,
  ];

  for (const file of evidenceFiles) {
    test(`${file} carries no forbidden class and no account figure`, () => {
      const text = read(file);
      expect(text.length).toBeGreaterThan(0);
      expect(classesIn(text)).toEqual([]);
      expect(hasAccountFigure(text)).toBe(false);
      expect(hasAbsoluteUserPath(text)).toBe(false);
    });
  }

  test("the probe's evidence file exists and records a verdict", () => {
    const text = read(`${CHANGE_FOLDER}/substitution-probe.md`);
    expect(text).toContain("Verdict");
    expect(text).toMatch(/PASS|FAIL/);
  });

  test("non-vacuity: the scanner reports all five planted classes", () => {
    const planted = [
      "PRIVACY-CANARY-transcript-body-3c9",
      "cost_usd=123.45",
      "tokens_input=987654",
      "sk-abcdefghijklmnopqrstuvwx",
      "PRIVACY-CANARY-prompt-text-7f1",
    ].join("\n");
    expect(classesIn(planted)).toEqual([...FORBIDDEN_CLASSES]);
    expect(hasAccountFigure(planted)).toBe(true);
  });

  test("non-vacuity: a clean sentence reports no class", () => {
    const clean = "The record names the seat, the binding model and the recorded model.";
    expect(classesIn(clean)).toEqual([]);
    expect(hasAccountFigure(clean)).toBe(false);
  });
});

/* ------------------------------------------------------------------------- */
/* The record and the three read surfaces (TC-SEATB-VIEW-004 steps 1 to 3)    */
/* ------------------------------------------------------------------------- */

const canaryStore = () => {
  // The delivered privacy canary store (cost, token and transcript fields
  // carrying canary values) read through the one declared projection.
  const store = buildOpencodeStore({ variant: "multi-group" });
  const projection = createOpencodeSeatProjection({
    opener: createBunSqliteStoreOpener(),
    storePath: store.path,
    now: () => "2026-12-01T00:00:00.000Z",
  });
  return { store, projection };
};

const seatSet = () =>
  resolveSeatBindingSet({
    profiles: readProfiles(ROOT),
    profileName: "delivery",
    checkoutAgents: readdirSync(join(ROOT, ".opencode/agent"))
      .filter((entry) => entry.endsWith(".md"))
      .map((entry) => entry.slice(0, -3))
      .sort(),
    namePrefix: NAME_PREFIX,
  });

describe("TC-SEATB-VIEW-004 privacy scan: the record and the three surfaces", () => {
  test("the verification record's key set is the closed DM-7 set and carries no canary", () => {
    const { store, projection } = canaryStore();
    const set = seatSet();
    const payload = compareSeatBinding({
      ref: "GH-422",
      repository: "github.com/owner/repo",
      attemptId: "attempt-422",
      providerProfile: "delivery",
      verifiedAt: "2026-12-01T00:00:00.000Z",
      set,
      sessions: projection({ sessionIds: store.heldSessionIds }),
    });
    expect(isDispatchSeatBindingPayload(payload)).toBe(true);
    expect(Object.keys(payload).sort()).toEqual([
      "attemptId",
      "basis",
      "counts",
      "entries",
      "entryCount",
      "providerProfile",
      "ref",
      "repository",
      "verifiedAt",
    ]);
    for (const entry of payload.entries) {
      expect(Object.keys(entry).sort()).toEqual(
        entry.verdict === "unobserved"
          ? ["agent", "bindingModel", "reason", "recordedModel", "seat", "sessionId", "verdict"]
          : ["agent", "bindingModel", "recordedModel", "seat", "sessionId", "verdict"],
      );
    }
    const serialised = JSON.stringify(payload);
    expect(classesIn(serialised)).toEqual([]);
    expect(hasAccountFigure(serialised)).toBe(false);
  });

  test("dispatch status carries no canary and no account figure, machine and human", () => {
    const set = seatSet();
    const data = buildStatusData({
      ref: "GH-422",
      repository: "github.com/owner/repo",
      record: {
        schema: "delivery.dispatch.lane.v1",
        ref: "GH-422",
        repository: "github.com/owner/repo",
        attemptId: "attempt-422",
        sessionId: "session-422",
        harnessKind: "opencode",
        owner: { processId: 4242, startedAt: "2026-12-01T00:00:00.000Z" },
        iterationOrdinal: 1,
        restartsConsumed: 0,
        state: "active",
        providerProfile: "delivery",
        seats: boundedLaneSeats(set.entries),
        recordedAt: "2026-12-01T00:00:00.000Z",
      },
      probe: "live",
      seats: boundedLaneSeats(set.entries),
      seatVerification: seatBindingVerificationView(
        compareSeatBinding({
          ref: "GH-422",
          repository: "github.com/owner/repo",
          attemptId: "attempt-422",
          providerProfile: "delivery",
          verifiedAt: "2026-12-01T00:00:00.000Z",
          set,
          sessions: [{ sessionId: "session-422", groups: [] }],
        }),
        "recorded",
      ),
    });
    for (const text of [JSON.stringify(data), renderDispatchStatusText(data)]) {
      expect(classesIn(text)).toEqual([]);
      expect(hasAccountFigure(text)).toBe(false);
    }
  });

  test("lanes carries no canary and no account figure, machine and human", () => {
    const set = seatSet();
    const computed = laneSeatFacts({
      seats: boundedLaneSeats(set.entries),
      newest: {
        ref: "GH-320",
        repository: "github.com/owner/repo",
        attemptId: "attempt-1",
        providerProfile: "delivery",
        verifiedAt: "2026-12-01T00:00:00.000Z",
        basis: "recorded",
        entryCount: 1,
        entries: [
          {
            sessionId: "session-1",
            agent: "pm",
            seat: "pm",
            bindingModel: set.entries.find((entry) => entry.agent === "pm")?.model ?? null,
            recordedModel: set.entries.find((entry) => entry.agent === "pm")?.model ?? null,
            verdict: "matched",
          },
        ],
        counts: { matched: 1, diverged: 0, unobserved: 0, unbound: 0 },
      },
    });
    if (computed === undefined) throw new Error("seat facts are absent");
    const data = laneData();
    const schedule = computeQueueSchedule(
      {
        ...laneFacts().facts,
      },
      { next: 20 },
    );
    const folded = foldLanes({
      schedule,
      economics: laneFacts().economics,
      degraded: laneFacts().degraded,
      seatFactsByLane: { [data.lanes[0]?.ref ?? "GH-320"]: computed },
      seatDetail: true,
    });
    for (const text of [JSON.stringify(folded), renderLanesHuman(folded)]) {
      expect(classesIn(text)).toEqual([]);
      expect(hasAccountFigure(text)).toBe(false);
    }
  });
});
