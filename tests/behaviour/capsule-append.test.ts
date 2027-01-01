/**
 * TC-CAP-006 — terminal `capsule.closed` exactly once (runtime half).
 *
 * The close is the final line, carries decision counts/event count/digest, and
 * seals the capsule against every later writer. The applied payload and
 * plan-mode absence complete in P3.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { queueParkRecordKey, readQueueParks } from "../../packages/core/src/app/queue";
import { resolveBrandIdentity } from "../../packages/core/src/branding/index";
import {
  QUEUE_PARK_RECORD_KIND,
  type CapsuleEvent,
  type QueueParkRecord,
  type StateStorePort,
} from "../../packages/core/src/contracts/index";
import { capsuleDigest, parseCapsuleEvents } from "../../packages/core/src/domain/capsule";
import {
  CAPSULE_FOLDER,
  CAPSULE_NOW,
  CAPSULE_REF,
  eventsText,
  makeEvent,
  makeMemoryFs,
  makeMemoryRuntime,
  payloadFor,
} from "../fixtures/capsule/harness";
import { createOperatorHarness } from "../fixtures/dispatch/operator/harness";
import {
  createProductionQueueHarness,
  DEFAULT_MODE_PROVIDER_PROFILES_CONFIG,
  makeCheckout,
  makeHarnessHome,
  PROVIDER_PROFILES_CONFIG_FILE,
  removeHome,
} from "../fixtures/queue/production/harness";

const changes = "/changes";
const folder = `/changes/2026-11/${CAPSULE_FOLDER}`;
const dirs = [changes, "/changes/2026-11", folder];

const closePayload = (events: readonly CapsuleEvent[]) => ({
  decisionCounts: { promoted: 3, rejected: 1 },
  eventCount: events.length,
  digest: capsuleDigest(events),
});

describe("TC-CAP-006 terminal close", () => {
  test("the close is the last line and carries counts, event count, and digest", () => {
    const memory = makeMemoryFs({ directories: dirs });
    const runtime = makeMemoryRuntime(memory, changes);
    for (const key of ["a", "b"]) {
      expect(
        runtime.append({
          changeRef: CAPSULE_REF,
          workspaceChangesDirectory: changes,
          writer: "commit",
          kind: "commit.landed",
          eventKey: key,
          payload: { commitSha: key.repeat(40) },
          runId: "run-0001",
        }).ok,
      ).toBe(true);
    }
    const before = runtime.read(CAPSULE_REF);
    expect(before.ok).toBe(true);
    if (!before.ok) return;
    const beforeText = memory.files.get(`${folder}/events.jsonl`) ?? "";
    const closed = runtime.close({
      changeRef: CAPSULE_REF,
      workspaceChangesDirectory: changes,
      writer: "closeout",
      eventKey: "capsule-closed",
      payload: closePayload(before.events),
      runId: "run-0001",
    });
    expect(closed.ok).toBe(true);
    if (closed.ok) expect(closed.appended).toBe(true);
    const after = runtime.read(CAPSULE_REF);
    expect(after.ok).toBe(true);
    if (!after.ok) return;
    const last = after.events[after.events.length - 1] as CapsuleEvent;
    expect(last.kind).toBe("capsule.closed");
    expect(last.payload).toEqual(closePayload(before.events));
    expect(before.events.length).toBe(3);
    const afterText = memory.files.get(`${folder}/events.jsonl`) ?? "";
    expect(afterText.startsWith(beforeText)).toBe(true);
  }, 30_000);

  test("every writer is refused after the close and the file is unchanged", () => {
    const memory = makeMemoryFs({
      directories: dirs,
      files: {
        [`${folder}/events.jsonl`]: eventsText([
          makeEvent(1, "capsule.opened", "closeout", payloadFor("capsule.opened")),
          makeEvent(2, "capsule.closed", "closeout", payloadFor("capsule.closed")),
        ]),
      },
    });
    const runtime = makeMemoryRuntime(memory, changes);
    const before = memory.files.get(`${folder}/events.jsonl`);
    for (const writer of ["phase", "commit", "verify", "closeout"] as const) {
      const kind =
        writer === "phase"
          ? "phase.transition"
          : writer === "commit"
            ? "commit.landed"
            : writer === "verify"
              ? "gate.outcome"
              : "closeout.step";
      const result = runtime.append({
        changeRef: CAPSULE_REF,
        workspaceChangesDirectory: changes,
        writer,
        kind,
        eventKey: `late-${writer}`,
        payload:
          kind === "phase.transition"
            ? { phaseId: "1", operation: "complete", outcome: "completed" }
            : kind === "commit.landed"
              ? { commitSha: "c".repeat(40) }
              : kind === "gate.outcome"
                ? { gateSet: "default", headSha: "c".repeat(40), gates: [] }
                : { stepId: "capsule", outcome: "applied" },
        runId: "run-0001",
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.code).toBe("capsule.post-close");
    }
    expect(memory.files.get(`${folder}/events.jsonl`)).toBe(before);
  }, 30_000);

  test("a re-run appends zero close events", () => {
    const memory = makeMemoryFs({ directories: dirs });
    const runtime = makeMemoryRuntime(memory, changes);
    const events = [makeEvent(1, "capsule.opened", "closeout", payloadFor("capsule.opened"))];
    const first = runtime.close({
      changeRef: CAPSULE_REF,
      workspaceChangesDirectory: changes,
      writer: "closeout",
      eventKey: "capsule-closed",
      payload: closePayload(events),
      runId: "run-0001",
    });
    expect(first.ok && first.appended).toBe(true);
    const text = memory.files.get(`${folder}/events.jsonl`);
    const second = runtime.close({
      changeRef: CAPSULE_REF,
      workspaceChangesDirectory: changes,
      writer: "closeout",
      eventKey: "capsule-closed-2",
      payload: closePayload(events),
      runId: "run-0002",
    });
    expect(second.ok).toBe(true);
    if (second.ok) {
      expect(second.appended).toBe(false);
      expect(second.reason).toBe("already-closed");
    }
    expect(memory.files.get(`${folder}/events.jsonl`)).toBe(text);
  }, 30_000);
});

// ===========================================================================
// GH-557 — the pause frames over the file runtime: the v6 kinds and writer,
// exactly-once frames per park episode, v1–v5 byte-identity, the non-gating
// disclosure mapping, the classified folder-absent absence, and the no-frame
// causes outside the closed lane-episode set.
// ===========================================================================
import {
  CAPSULE_ACCEPTED_SCHEMA_IDS,
  CAPSULE_EVENT_KINDS,
  CAPSULE_PAUSE_EPISODE_CAUSES,
  CAPSULE_PAUSE_RESUMED_BY,
  CAPSULE_PAYLOAD_FIELDS,
  CAPSULE_V6_SCHEMA_ID,
  CAPSULE_WRITERS,
} from "../../packages/core/src/contracts/index";
import {
  buildCapsulePauseFrame,
  buildCapsuleResumeFrame,
  capsuleDisclosureOf,
  capsulePauseEventKey,
  capsuleResumeEventKey,
  isCapsulePauseEpisodeCause,
} from "../../packages/core/src/domain/capsule";

const PAUSE_EPISODE = "pause-GH-240-e1";

const pauseAppendRequest = (
  eventKey: string,
  payload: {
    readonly cause:
      | "peak-window"
      | "quota-exhausted"
      | "balance-below-floor"
      | "owner-hold"
      | "maintenance";
    readonly startedAt: string;
    readonly episodeId: string;
    readonly until?: string;
  } = {
    cause: "owner-hold",
    startedAt: CAPSULE_NOW,
    episodeId: PAUSE_EPISODE,
  },
) => ({
  changeRef: CAPSULE_REF,
  workspaceChangesDirectory: changes,
  writer: "dispatch" as const,
  kind: "delivery.paused" as const,
  eventKey,
  payload,
  runId: "run-0001",
  schemaId: CAPSULE_V6_SCHEMA_ID,
});

describe("GH-557 the pause frames append exactly once and disclose non-gating", () => {
  test("the v6 vocabulary: envelope identity, kinds, writer and payload field sets", () => {
    expect(CAPSULE_V6_SCHEMA_ID).toBe("delivery.capsule.event.v6");
    expect([...CAPSULE_ACCEPTED_SCHEMA_IDS]).toEqual([
      "delivery.capsule.event.v1",
      "delivery.capsule.event.v2",
      "delivery.capsule.event.v3",
      "delivery.capsule.event.v4",
      "delivery.capsule.event.v5",
      "delivery.capsule.event.v6",
    ]);
    expect([...CAPSULE_EVENT_KINDS]).toContain("delivery.paused");
    expect([...CAPSULE_EVENT_KINDS]).toContain("delivery.resumed");
    expect([...CAPSULE_WRITERS]).toContain("dispatch");
    expect([...CAPSULE_PAYLOAD_FIELDS["delivery.paused"].required]).toEqual([
      "cause",
      "startedAt",
      "episodeId",
    ]);
    expect([...CAPSULE_PAYLOAD_FIELDS["delivery.paused"].optional]).toEqual(["until"]);
    expect([...CAPSULE_PAYLOAD_FIELDS["delivery.resumed"].required]).toEqual([
      "episodeId",
      "endedAt",
      "resumedBy",
    ]);
    expect([...CAPSULE_PAYLOAD_FIELDS["delivery.resumed"].optional]).toEqual(["preservation"]);
    // The closed lane-episode cause set: every delivered lane-episode cause is
    // in; `liveness-stall` and the queue-entry condition causes stay out.
    expect([...CAPSULE_PAUSE_EPISODE_CAUSES]).toEqual([
      "peak-window",
      "quota-exhausted",
      "balance-below-floor",
      "owner-hold",
      "maintenance",
    ]);
    for (const cause of CAPSULE_PAUSE_EPISODE_CAUSES) {
      expect(isCapsulePauseEpisodeCause(cause)).toBe(true);
    }
    for (const cause of [
      "liveness-stall",
      "provider-window",
      "provider-quota",
      "preempted-for-close-item",
    ]) {
      expect(isCapsulePauseEpisodeCause(cause)).toBe(false);
    }
    expect([...CAPSULE_PAUSE_RESUMED_BY]).toEqual(["operator", "window-end", "daemon-recovery"]);
  }, 30_000);

  test("one park episode appends exactly one paused frame and closes with exactly one resumed frame", () => {
    const memory = makeMemoryFs({ directories: dirs });
    const runtime = makeMemoryRuntime(memory, changes);
    const frame = buildCapsulePauseFrame({
      workItemRef: CAPSULE_REF,
      runId: "run-gh557",
      occurredAt: CAPSULE_NOW,
      cause: "maintenance",
      startedAt: CAPSULE_NOW,
      episodeId: PAUSE_EPISODE,
      until: "2027-01-05T04:00:00.000Z",
    });
    expect(frame.schemaId).toBe(CAPSULE_V6_SCHEMA_ID);
    expect(frame.writer).toBe("dispatch");
    expect(frame.eventKey).toBe(capsulePauseEventKey(CAPSULE_REF, PAUSE_EPISODE));
    const first = runtime.append(pauseAppendRequest(frame.eventKey, frame.payload));
    expect(first.ok).toBe(true);
    if (first.ok) expect(first.appended).toBe(true);

    // The exactly-once rule: the deterministic event key replays as an
    // appended:false idempotent answer and the bytes stay unchanged.
    const textAfterFirst = memory.files.get(`${folder}/events.jsonl`) ?? "";
    const replay = runtime.append(pauseAppendRequest(frame.eventKey, frame.payload));
    expect(replay.ok).toBe(true);
    if (replay.ok) {
      expect(replay.appended).toBe(false);
      expect(replay.reason).toBe("duplicate");
    }
    expect(memory.files.get(`${folder}/events.jsonl`)).toBe(textAfterFirst);

    // The episode closes with exactly one resumed frame under its own key.
    const resumed = buildCapsuleResumeFrame({
      workItemRef: CAPSULE_REF,
      runId: "run-gh557",
      occurredAt: CAPSULE_NOW,
      episodeId: PAUSE_EPISODE,
      endedAt: CAPSULE_NOW,
      resumedBy: "operator",
      preservation: "preserved",
    });
    expect(resumed.eventKey).toBe(capsuleResumeEventKey(CAPSULE_REF, PAUSE_EPISODE));
    const closed = runtime.append({
      changeRef: CAPSULE_REF,
      workspaceChangesDirectory: changes,
      writer: resumed.writer,
      kind: resumed.kind,
      eventKey: resumed.eventKey,
      payload: resumed.payload,
      runId: resumed.runId,
      schemaId: resumed.schemaId,
    });
    expect(closed.ok).toBe(true);

    const read = runtime.read(CAPSULE_REF);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    const paused = read.events.filter((event) => event.kind === "delivery.paused");
    const resumes = read.events.filter((event) => event.kind === "delivery.resumed");
    expect(paused).toHaveLength(1);
    expect(resumes).toHaveLength(1);
    expect((paused[0] as CapsuleEvent).payload).toEqual(frame.payload);
    expect((paused[0] as CapsuleEvent).schemaId).toBe(CAPSULE_V6_SCHEMA_ID);
    expect((resumes[0] as CapsuleEvent).payload).toEqual(resumed.payload);
  }, 30_000);

  test("a v6 pause frame appends after v1–v5 lines and the delivered bytes stay identical", () => {
    const before = eventsText([
      makeEvent(1, "capsule.opened", "closeout", payloadFor("capsule.opened")),
      makeEvent(2, "commit.landed", "commit", payloadFor("commit.landed")),
    ]);
    const memory = makeMemoryFs({
      directories: dirs,
      files: { [`${folder}/events.jsonl`]: before },
    });
    const runtime = makeMemoryRuntime(memory, changes);
    const frame = buildCapsulePauseFrame({
      workItemRef: CAPSULE_REF,
      runId: "run-gh557",
      occurredAt: CAPSULE_NOW,
      cause: "peak-window",
      startedAt: CAPSULE_NOW,
      episodeId: PAUSE_EPISODE,
    });
    const appended = runtime.append({
      changeRef: CAPSULE_REF,
      workspaceChangesDirectory: changes,
      writer: frame.writer,
      kind: frame.kind,
      eventKey: frame.eventKey,
      payload: frame.payload,
      runId: frame.runId,
      schemaId: frame.schemaId,
    });
    expect(appended.ok).toBe(true);
    const after = memory.files.get(`${folder}/events.jsonl`) ?? "";
    expect(after.startsWith(before)).toBe(true);
    const read = runtime.read(CAPSULE_REF);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.events[0]).toEqual(
      makeEvent(1, "capsule.opened", "closeout", payloadFor("capsule.opened")),
    );
    expect(read.events[1]).toEqual(
      makeEvent(2, "commit.landed", "commit", payloadFor("commit.landed")),
    );
    expect(read.events[2]?.schemaId).toBe(CAPSULE_V6_SCHEMA_ID);
  }, 30_000);

  test("the disclosure mapping is bounded and a folder-absent capsule answers the classified absence", () => {
    // The ok mapping carries the appended fact and the deterministic key.
    const ok = capsuleDisclosureOf(
      { ok: true, appended: true, sequence: 4, eventKey: "key" },
      "key",
    );
    expect(ok.appended).toBe(true);
    expect(ok.eventKey).toBe("key");
    const replayed = capsuleDisclosureOf(
      { ok: true, appended: false, eventKey: "key", reason: "duplicate" },
      "key",
    );
    expect(replayed.appended).toBe(false);
    expect(replayed.detail).toBe("duplicate");

    // The failure mapping carries the classified code without inventing a pass.
    const failed = capsuleDisclosureOf(
      { ok: false, code: "capsule.folder-absent", detail: "the change folder does not exist" },
      "key",
    );
    expect(failed.appended).toBe(false);
    expect(failed.code).toBe("capsule.folder-absent");
    expect(failed.detail).toBe("the change folder does not exist");

    // The runtime's own absence: no change folder, no frame, no partial bytes.
    const memory = makeMemoryFs({ directories: [changes] });
    const runtime = makeMemoryRuntime(memory, changes);
    const refused = runtime.append(
      pauseAppendRequest(capsulePauseEventKey(CAPSULE_REF, PAUSE_EPISODE)),
    );
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.code).toBe("capsule.folder-absent");
    expect(memory.files.get(`${folder}/events.jsonl`)).toBeUndefined();
  }, 30_000);
});

describe("GH-557 the resumed-frame closures", () => {
  test("each resumedBy verdict builds one valid closure frame and the pair shares the episode key pair", () => {
    const memory = makeMemoryFs({ directories: dirs });
    const runtime = makeMemoryRuntime(memory, changes);
    const episodeId = "pause-GH-240-close";
    const paused = buildCapsulePauseFrame({
      workItemRef: CAPSULE_REF,
      runId: "run-gh557",
      occurredAt: CAPSULE_NOW,
      cause: "owner-hold",
      startedAt: CAPSULE_NOW,
      episodeId,
    });
    expect(runtime.append(pauseAppendRequest(paused.eventKey, paused.payload)).ok).toBe(true);
    for (const resumedBy of ["operator", "window-end", "daemon-recovery"] as const) {
      const resumed = buildCapsuleResumeFrame({
        workItemRef: CAPSULE_REF,
        runId: "run-gh557",
        occurredAt: CAPSULE_NOW,
        episodeId,
        endedAt: CAPSULE_NOW,
        resumedBy,
        preservation: "preserved",
      });
      expect(resumed.schemaId).toBe(CAPSULE_V6_SCHEMA_ID);
      expect(resumed.eventKey).toBe(capsuleResumeEventKey(CAPSULE_REF, episodeId));
      const appended = runtime.append({
        changeRef: CAPSULE_REF,
        workspaceChangesDirectory: changes,
        writer: resumed.writer,
        kind: resumed.kind,
        eventKey: resumed.eventKey,
        payload: resumed.payload,
        runId: resumed.runId,
        schemaId: resumed.schemaId,
      });
      // The deterministic key keeps the closure exactly-once per episode: the
      // first verdict lands, the replays answer appended:false.
      expect(appended.ok).toBe(true);
      if (appended.ok) {
        expect([true, false]).toContain(appended.appended);
      }
    }
    const read = runtime.read(CAPSULE_REF);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    const resumes = read.events.filter((event) => event.kind === "delivery.resumed");
    expect(resumes).toHaveLength(1);
    expect((resumes[0] as CapsuleEvent).payload.resumedBy).toBe("operator");
  }, 30_000);
});

// ===========================================================================
// GH-557 PROOF-06 / RFIND-15 / RFIND-23 — the production composition's
// automatic park and read-time recovery frames, plus the non-gating failure
// disclosure beside the unchanged command outcome.
// ===========================================================================
const PEAK_PROOF_CONFIG = `${DEFAULT_MODE_PROVIDER_PROFILES_CONFIG}`
  .replace(
    `      base:
        tier: build`,
    `      base:
        tier: build
        peakWindows:
          graceSeconds: 5
          windows:
            - { timezone: UTC, startSecondsOfDay: 21600, endSecondsOfDay: 36001, multiplier: 2, bufferBeforeSeconds: 5, bufferAfterSeconds: 5 }`,
  )
  .concat("lane:\n  liveness-interval: 1000\n  restart-budget: 3\n  disable-worktrees: true\n");

const admissionBeforeWindowClock = (admissionIso: string, watchStartIso: string) => {
  const admissionMs = Date.parse(admissionIso);
  let watchMs = Date.parse(watchStartIso);
  return {
    clock: {
      nowMs: () => admissionMs,
      nowIso: () => new Date(watchMs).toISOString(),
    },
    runCadenceWait: (cadenceMs: number) => {
      watchMs += cadenceMs;
      return { promise: Promise.resolve(), cancel: () => {} };
    },
  };
};

const seedParkRecord = (store: StateStorePort, record: QueueParkRecord): void => {
  const acquired = store.acquireFence("seed-pause-proof");
  expect(acquired.ok).toBe(true);
  if (!acquired.ok) return;
  try {
    const appended = store.append(acquired.value.handle, {
      kind: QUEUE_PARK_RECORD_KIND,
      recordKey: queueParkRecordKey(record.ref),
      payload: record as never,
    });
    expect(appended.ok).toBe(true);
  } finally {
    store.releaseFence(acquired.value.handle);
  }
};

const capsuleEventsAt = (eventsPath: string) => {
  const parsed = parseCapsuleEvents(existsSync(eventsPath) ? readFileSync(eventsPath, "utf8") : "");
  expect(parsed.ok).toBe(true);
  return parsed.ok ? parsed.events : [];
};

describe("GH-557 the production automatic park and read-time recovery append their capsule frames", () => {
  test("PROOF-06: a window-open run-path park through the production park wiring appends one delivery.paused frame", async () => {
    const ref = "GH-5591";
    const origin = "https://github.com/owner/repo.git";
    const brandResult = resolveBrandIdentity({ workingName: "delivery-os" });
    if (!brandResult.ok) throw new Error("brand resolution failed");
    const brand = brandResult.value;
    const root = makeHarnessHome("gh557-proof06-auto-park-frame");
    let harness: ReturnType<typeof createProductionQueueHarness> | undefined;
    try {
      const checkout = makeCheckout(root, "checkout", origin);
      const folder = join(
        checkout.directory,
        "doc",
        "changes",
        "2026-11",
        `2026-11-08--${ref}--pause-proof`,
      );
      mkdirSync(folder, { recursive: true });
      const eventsPath = join(folder, "events.jsonl");
      writeFileSync(
        join(checkout.directory, brand.configDirectoryName, PROVIDER_PROFILES_CONFIG_FILE),
        PEAK_PROOF_CONFIG,
      );
      harness = createProductionQueueHarness({
        label: "gh557-proof06-auto-park-frame",
        workingDirectory: checkout.directory,
        originUrl: origin,
        ...admissionBeforeWindowClock("2026-11-08T05:59:50.000Z", "2026-11-08T10:00:00.000Z"),
      });
      expect((await harness.run(["queue", "add", ref, "--json"])).exitCode).toBe(0);
      await harness.run(["dispatch", ref, "--json"]);

      const parks = readQueueParks(harness.store);
      expect(parks.ok).toBe(true);
      if (!parks.ok) return;
      const parked = parks.records.find(
        (record) =>
          record.ref === ref && record.cause === "peak-window" && record.recoveryState === "parked",
      );
      expect(parked).toBeDefined();

      const frames = capsuleEventsAt(eventsPath);
      const paused = frames.filter((event) => event.kind === "delivery.paused");
      expect(paused).toHaveLength(1);
      const payload = paused[0]?.payload as Record<string, unknown> | undefined;
      expect(payload?.cause).toBe("peak-window");
      expect(payload?.until).toBe(parked?.until);
      expect(payload?.episodeId).toBe(parked?.episodeId);
    } finally {
      harness?.dispose();
      removeHome(root);
    }
  }, 60_000);

  test("RFIND-15: a read-time expired maintenance park recovers with one window-end resumed frame", async () => {
    const ref = "GH-5599";
    const origin = "https://github.com/owner/repo.git";
    const root = makeHarnessHome("gh557-rfind15-read-time-frame");
    let harness: ReturnType<typeof createProductionQueueHarness> | undefined;
    try {
      const checkout = makeCheckout(root, "checkout", origin);
      const folder = join(
        checkout.directory,
        "doc",
        "changes",
        "2026-11",
        `2026-11-08--${ref}--pause-proof`,
      );
      mkdirSync(folder, { recursive: true });
      const eventsPath = join(folder, "events.jsonl");
      harness = createProductionQueueHarness({
        label: "gh557-rfind15-read-time-frame",
        workingDirectory: checkout.directory,
        originUrl: origin,
        clock: {
          nowMs: () => Date.parse("2026-11-08T10:00:00.000Z"),
          nowIso: () => "2026-11-08T10:00:00.000Z",
        },
      });
      seedParkRecord(harness.store, {
        schema: "delivery.queue.park.v1",
        ref,
        repository: "github.com/owner/repo",
        cause: "maintenance",
        conditionType: "provider-window",
        condition: { type: "provider-window", expiresAt: "2026-11-08T09:00:00.000Z" },
        recheckMs: 60_000,
        evaluatedAt: "2026-11-08T08:00:00.000Z",
        recoveryState: "parked",
        providerProfile: "base",
        until: "2026-11-08T09:00:00.000Z",
        windowEnd: "2026-11-08T09:00:00.000Z",
        stoppedAt: "2026-11-08T08:00:00.000Z",
        preservation: "preserved",
        episodeId: "pause-maintenance-GH-5599-e1",
        recordedAt: "2026-11-08T08:00:00.000Z",
      });

      expect((await harness.run(["queue", "add", ref, "--json"])).exitCode).toBe(0);

      const parks = readQueueParks(harness.store);
      expect(parks.ok).toBe(true);
      if (!parks.ok) return;
      const latest = [...parks.records].reverse().find((record) => record.ref === ref);
      expect(latest?.recoveryState).toBe("recovered");

      const frames = capsuleEventsAt(eventsPath);
      const resumed = frames.filter((event) => event.kind === "delivery.resumed");
      expect(resumed).toHaveLength(1);
      const payload = resumed[0]?.payload as Record<string, unknown> | undefined;
      expect(payload?.resumedBy).toBe("window-end");
      expect(payload?.episodeId).toBe("pause-maintenance-GH-5599-e1");
    } finally {
      harness?.dispose();
      removeHome(root);
    }
  }, 60_000);

  test("RFIND-23: an automatic park whose capsule append fails discloses the failure beside the unchanged run outcome", async () => {
    const ref = "GH-5598";
    const origin = "https://github.com/owner/repo.git";
    const brandResult = resolveBrandIdentity({ workingName: "delivery-os" });
    if (!brandResult.ok) throw new Error("brand resolution failed");
    const brand = brandResult.value;
    const root = makeHarnessHome("gh557-rfind23-auto-disclosure");
    let harness: ReturnType<typeof createProductionQueueHarness> | undefined;
    try {
      const checkout = makeCheckout(root, "checkout", origin);
      writeFileSync(
        join(checkout.directory, brand.configDirectoryName, PROVIDER_PROFILES_CONFIG_FILE),
        PEAK_PROOF_CONFIG,
      );
      harness = createProductionQueueHarness({
        label: "gh557-rfind23-auto-disclosure",
        workingDirectory: checkout.directory,
        originUrl: origin,
        ...admissionBeforeWindowClock("2026-11-08T05:59:50.000Z", "2026-11-08T10:00:00.000Z"),
      });
      expect((await harness.run(["queue", "add", ref, "--json"])).exitCode).toBe(0);
      const run = await harness.run(["dispatch", ref, "--json"]);
      // The park outcome is unchanged and the absent change folder is
      // disclosed beside it.
      const parks = readQueueParks(harness.store);
      expect(parks.ok).toBe(true);
      if (!parks.ok) return;
      expect(
        parks.records.some(
          (record) =>
            record.ref === ref &&
            record.cause === "peak-window" &&
            record.recoveryState === "parked",
        ),
      ).toBe(true);
      expect(run.stderr).toContain("capsule append failed");
      expect(run.stderr).toContain("capsule.folder-absent");
    } finally {
      harness?.dispose();
      removeHome(root);
    }
  }, 60_000);
});

describe("GH-557 RFIND-23 the operator release carries its failed pause-close disclosure", () => {
  test("a release close with no change folder discloses capsule.folder-absent beside the unchanged release outcome", async () => {
    const ref = "GH-5597";
    const harness = createOperatorHarness({ label: "gh557-rfind23-release-disclosure", ref });
    try {
      harness.seedLane({ ref, sessionId: "ses-release-1" });
      const stop = await harness.run(["--json", "dispatch", "stop", ref, "--cause", "owner-hold"]);
      expect(stop.exit).toBe(0);
      const release = await harness.run([
        "--json",
        "queue",
        "release",
        ref,
        "--holder",
        "operator-proof",
      ]);
      expect(release.exit).toBe(0);
      const data = release.envelope?.data as Record<string, unknown> | undefined;
      const capsule = data?.capsule as
        | { readonly appended?: boolean; readonly code?: string }
        | undefined;
      expect(capsule?.appended).toBe(false);
      expect(capsule?.code).toBe("capsule.folder-absent");
    } finally {
      harness.dispose();
    }
  }, 60_000);
});
