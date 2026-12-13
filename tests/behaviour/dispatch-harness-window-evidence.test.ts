/**
 * TC-08 — the effective window and origin as additive evidence (GH-480; AC-08).
 *
 * The attempt record and the durable lane record carry the configured members
 * and validate them when present; `dispatch status` reports them; a pre-change
 * record without them still reads and renders exactly as before; and the
 * failure-envelope `detail.harness` slot stays the closed four members.
 */
import { describe, expect, test } from "bun:test";
import {
  appendDispatchAttempt,
  appendDispatchLane,
  isDispatchLaneRecord,
  readDispatchAttempts,
  readDispatchLanes,
} from "../../packages/core/src/app/dispatch-ledger";
import { buildStatusData } from "../../packages/core/src/domain/dispatch-operator-view";
import { renderDispatchStatusText } from "../../packages/cli/src/output/dispatch-text";
import {
  DISPATCH_ATTEMPT_PAYLOAD_SCHEMA,
  DISPATCH_LANE_PAYLOAD_SCHEMA,
  DEFAULT_HARNESS_MODE,
  HARNESS_SUPPORTED_VERSION_WINDOW,
  type DispatchAttemptRecord,
  type DispatchLaneRecord,
} from "../../packages/core/src/contracts/index";
import {
  createHarnessAdmission,
  harnessFactsRefusal,
  productionHarnessRegistrations,
} from "../../packages/cli/src/production";
import { createDispatchState } from "../fixtures/dispatch/harness";

const NOW = "2026-12-13T10:00:00.000Z";
const REPOSITORY = "github.com/owner/repo";
const CONFIGURED = ["2.5", "2.4", "2.3", "2.2"] as const;

const attemptRecord = (): DispatchAttemptRecord => ({
  schema: DISPATCH_ATTEMPT_PAYLOAD_SCHEMA,
  attemptId: "attempt-480",
  repository: REPOSITORY,
  ref: "GH-480",
  harness: "opencode",
  evidenceClass: "pilot",
  startedAt: NOW,
  finishedAt: NOW,
  handoverState: "authoritative",
  outcome: "completed",
  token: "finished",
  comparison: { class: "not-applicable", token: null, outcome: "not-applicable" },
  falseSuccess: false,
  corroboration: { pmNotes: "not-applicable", tracker: "not-applicable", ci: "not-applicable" },
  evidenceRefs: [],
  harnessVersion: "2.5.1",
  versionVerdict: "inside",
  versionWindow: [...CONFIGURED],
  versionWindowOrigin: "configured",
  recordedAt: NOW,
});

const laneRecord = (withWindow: boolean): DispatchLaneRecord => ({
  schema: DISPATCH_LANE_PAYLOAD_SCHEMA,
  ref: "GH-480",
  repository: REPOSITORY,
  attemptId: "attempt-480",
  sessionId: "session-1",
  harnessKind: "opencode",
  owner: { processId: 1234, startedAt: NOW },
  iterationOrdinal: 1,
  restartsConsumed: 0,
  state: "active",
  ...(withWindow
    ? { versionWindow: [...CONFIGURED], versionWindowOrigin: "configured" as const }
    : {}),
  recordedAt: NOW,
});

describe("TC-08 the attempt and lane records carry the window additively", () => {
  test("the attempt record carries the configured window and origin and reads back", () => {
    const state = createDispatchState("gh480-evidence-attempt");
    const appended = appendDispatchAttempt(state.store, state.fenceToken, attemptRecord());
    expect(appended.ok).toBe(true);
    const read = readDispatchAttempts(state.store);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.records).toHaveLength(1);
    expect(read.records[0]?.versionWindow).toEqual([...CONFIGURED]);
    expect(read.records[0]?.versionWindowOrigin).toBe("configured");
  });

  test("the lane record carries the members and status reports them", () => {
    const state = createDispatchState("gh480-evidence-lane");
    const record = laneRecord(true);
    expect(isDispatchLaneRecord(record)).toBe(true);
    const appended = appendDispatchLane(state.store, state.fenceToken, record);
    expect(appended.ok).toBe(true);

    const read = readDispatchLanes(state.store);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    const stored = read.records[0];
    expect(stored?.versionWindow).toEqual([...CONFIGURED]);
    expect(stored?.versionWindowOrigin).toBe("configured");

    const status = buildStatusData({
      ref: "GH-480",
      repository: REPOSITORY,
      record: stored,
      probe: undefined,
    });
    expect(status.versionWindow).toEqual([...CONFIGURED]);
    expect(status.versionWindowOrigin).toBe("configured");

    // RFIND-13: the additive human lines are rendered from that data, one each
    // when the fact is present.
    const text = renderDispatchStatusText(status);
    expect(text).toContain(`versionWindow=${CONFIGURED.join(",")}`);
    expect(text).toContain("versionWindowOrigin=configured");
  });
});

describe("TC-08 a pre-change record still reads and status omits the absent fact", () => {
  test("a lane record without the members reads and renders no window", () => {
    const state = createDispatchState("gh480-evidence-prechange");
    const record = laneRecord(false);
    expect(isDispatchLaneRecord(record)).toBe(true);
    const appended = appendDispatchLane(state.store, state.fenceToken, record);
    expect(appended.ok).toBe(true);

    const read = readDispatchLanes(state.store);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    const stored = read.records[0];
    expect(stored === undefined ? false : Object.hasOwn(stored, "versionWindow")).toBe(false);

    const status = buildStatusData({
      ref: "GH-480",
      repository: REPOSITORY,
      record: stored,
      probe: undefined,
    });
    expect(Object.hasOwn(status, "versionWindow")).toBe(false);
    expect(Object.hasOwn(status, "versionWindowOrigin")).toBe(false);
    // RFIND-13: the pre-change rendering carries neither additive line.
    const text = renderDispatchStatusText(status);
    expect(text).not.toContain("versionWindow=");
    expect(text).not.toContain("versionWindowOrigin=");
  });

  test("a malformed present window is refused rather than stored", () => {
    const state = createDispatchState("gh480-evidence-invalid");
    for (const value of [[], ["2.5", "2.5"], ["v2.5"], Array.from({ length: 17 }, () => "2.5")]) {
      const record = { ...laneRecord(true), versionWindow: value };
      expect(isDispatchLaneRecord(record), JSON.stringify(value)).toBe(false);
      expect(appendDispatchLane(state.store, state.fenceToken, record as never).ok).toBe(false);
    }
  });
});

describe("TC-08 the admission facts carry the window and the envelope stays closed", () => {
  test("the shipped default facts carry the window with origin shipped", async () => {
    const admission = createHarnessAdmission({
      kind: "opencode",
      mode: DEFAULT_HARNESS_MODE,
      versionWindow: HARNESS_SUPPORTED_VERSION_WINDOW.minors,
      versionWindowOrigin: "shipped",
      registrations: productionHarnessRegistrations,
      versionProbe: async () => ({ status: "answered", stdout: "opencode v2.3.2" }),
      now: () => 0,
    });
    const result = await admission();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.facts.versionWindow).toEqual([...HARNESS_SUPPORTED_VERSION_WINDOW.minors]);
    expect(result.facts.versionWindowOrigin).toBe("shipped");
    expect(harnessFactsRefusal(result.facts)).toBeUndefined();
  });

  test("an outside refusal carries no window member on detail.harness", () => {
    const refusal = harnessFactsRefusal({
      kind: "opencode",
      observedVersion: "3.0.0",
      versionVerdict: "outside",
      mode: DEFAULT_HARNESS_MODE,
      versionWindow: [...CONFIGURED],
      versionWindowOrigin: "configured",
    });
    expect(refusal?.code).toBe("harness.version.unsupported");
    const detail = refusal?.harness ?? {};
    for (const key of Object.keys(detail)) {
      expect(["kind", "observedVersion", "versionVerdict", "mode"]).toContain(key);
    }
    expect(Object.hasOwn(detail, "versionWindow")).toBe(false);
    expect(Object.hasOwn(detail, "versionWindowOrigin")).toBe(false);
  });
});
