/**
 * GH-527 acceptance — additive capsule payload keys and the concurrent-append
 * lock rehearsal (AC-03, AC-08; TC-11).
 *
 * Authored by the acceptance author before any coder phase (data flag). The
 * additive-key read tolerance is expected red on the base tree: the delivered
 * reader refuses undeclared payload keys, while the delivered strict append
 * refusal stays green. Every case drives the shipped pure parser and the
 * shipped capsule file runtime and append lock over a temp change tree or an
 * injected memory filesystem and lock scheduler.
 */
import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createCapsuleFileRuntime } from "../../packages/adapters/src/file/capsule";
import type {
  CapsuleAppendResult,
  CapsuleEvent,
  CapsuleFileSystemFacts,
  CapsuleLockScheduler,
  CapsulePayload,
  CapsuleReadResult,
  CapsuleRefusalCode,
} from "../../packages/core/src/contracts/index";
import {
  CAPSULE_MAX_EVENT_PAYLOAD_BYTES,
  type CapsuleEventSchemaId,
} from "../../packages/core/src/contracts/index";
import { capsuleDigest, parseCapsuleEvents } from "../../packages/core/src/domain/capsule";
import {
  CAPSULE_FOLDER,
  CAPSULE_MONTH,
  CAPSULE_NOW,
  CAPSULE_REF,
  capsuleRules,
  eventsText,
  makeChangeTree,
  makeEvent,
  makeMemoryFs,
  makeNodeRuntime,
  payloadFor,
} from "../fixtures/capsule/harness";

const CHANGES = "/changes";
const FOLDER = `${CHANGES}/${CAPSULE_MONTH}/${CAPSULE_FOLDER}`;
const EVENTS = `${FOLDER}/events.jsonl`;
const LOCK = `${EVENTS}.lock`;
const DIRECTORIES = [CHANGES, `${CHANGES}/${CAPSULE_MONTH}`, FOLDER];

const GATE_ADDITIVE_PAYLOAD: CapsulePayload = {
  ...payloadFor("gate.outcome"),
  tier: "T2",
  productTreeHash: "1".repeat(40),
  baseTreeHash: "2".repeat(40),
  toolchainHash: "3".repeat(40),
  futureKey: "preserve-me",
};

const PHASE_ADDITIVE_PAYLOAD: CapsulePayload = {
  ...payloadFor("phase.transition"),
  tier: "T2",
  additiveNote: "preserve-me",
};

const openedEvent = (): CapsuleEvent =>
  makeEvent(1, "capsule.opened", "contract", payloadFor("capsule.opened"), {
    eventKey: "acceptance-opened",
  });

const additiveSeedEvents = (): readonly CapsuleEvent[] => [
  openedEvent(),
  makeEvent(2, "phase.transition", "phase", PHASE_ADDITIVE_PAYLOAD, {
    eventKey: "acceptance-phase-additive",
  }),
  makeEvent(3, "gate.outcome", "verify", GATE_ADDITIVE_PAYLOAD, {
    eventKey: "acceptance-gate-additive",
  }),
];

const requireOk = (result: CapsuleReadResult): readonly CapsuleEvent[] => {
  if (!result.ok) {
    throw new Error(`expected a parsed capsule, received ${result.code}: ${result.detail}`);
  }
  return result.events;
};

const assertAdditivePreserved = (events: readonly CapsuleEvent[]): void => {
  const gate = events.find((event) => event.kind === "gate.outcome");
  if (gate === undefined) throw new Error("the gate.outcome event is missing");
  expect(gate.payload.gateSet).toBe("default");
  expect(gate.payload.headSha).toBe("a".repeat(40));
  expect(gate.payload.tier).toBe("T2");
  expect(gate.payload.productTreeHash).toBe("1".repeat(40));
  expect(gate.payload.baseTreeHash).toBe("2".repeat(40));
  expect(gate.payload.toolchainHash).toBe("3".repeat(40));
  expect(gate.payload.futureKey).toBe("preserve-me");

  const phase = events.find((event) => event.kind === "phase.transition");
  if (phase === undefined) throw new Error("the phase.transition event is missing");
  expect(phase.payload.phaseId).toBe("1");
  expect(phase.payload.operation).toBe("complete");
  expect(phase.payload.outcome).toBe("completed");
  expect(phase.payload.tier).toBe("T2");
  expect(phase.payload.additiveNote).toBe("preserve-me");
};

const canonicalJson = (value: unknown): string => {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(",")}}`;
};

const sha256CanonicalPayloads = (payloads: readonly CapsulePayload[]): string =>
  createHash("sha256").update(canonicalJson(payloads)).digest("hex");

const envelopeOf = (event: CapsuleEvent): Record<string, unknown> => ({
  schemaId: event.schemaId,
  sequence: event.sequence,
  eventKey: event.eventKey,
  workItemRef: event.workItemRef,
  runId: event.runId,
  kind: event.kind,
  writer: event.writer,
  occurredAt: event.occurredAt,
  payload: event.payload,
});

const jsonLine = (value: unknown): string => `${JSON.stringify(value)}\n`;

const withTarget = (target: Record<string, unknown>): string =>
  `${jsonLine(envelopeOf(openedEvent()))}${jsonLine(target)}`;

describe("AC-03 additive payload keys parse and are preserved on read", () => {
  test("a gate.outcome event carrying its required keys plus additive hashes parses and keeps all four keys", () => {
    const events = additiveSeedEvents();
    const read = requireOk(parseCapsuleEvents(eventsText(events)));

    expect(read).toHaveLength(3);
    assertAdditivePreserved(read);
  });

  test("a phase.transition event with an additive key parses and keeps the declared phaseId and operation", () => {
    const read = requireOk(
      parseCapsuleEvents(
        eventsText([
          openedEvent(),
          makeEvent(2, "phase.transition", "phase", PHASE_ADDITIVE_PAYLOAD, {
            eventKey: "acceptance-phase-only-additive",
          }),
        ]),
      ),
    );

    const phase = read.find((event) => event.kind === "phase.transition");
    if (phase === undefined) throw new Error("the phase.transition event is missing");
    expect(phase.payload.phaseId).toBe("1");
    expect(phase.payload.operation).toBe("complete");
    expect(phase.payload.outcome).toBe("completed");
    expect(phase.payload.tier).toBe("T2");
    expect(phase.payload.additiveNote).toBe("preserve-me");
  });

  test("accepted v1, v2 and v3 schema ids all accept and preserve additive payload keys", () => {
    const schemaIds: readonly CapsuleEventSchemaId[] = [
      "delivery.capsule.event.v1",
      "delivery.capsule.event.v2",
      "delivery.capsule.event.v3",
    ];
    for (const schemaId of schemaIds) {
      const read = requireOk(
        parseCapsuleEvents(
          eventsText([
            makeEvent(1, "capsule.opened", "contract", payloadFor("capsule.opened"), {
              eventKey: `opened-${schemaId}`,
              schemaId,
            }),
            makeEvent(2, "gate.outcome", "verify", GATE_ADDITIVE_PAYLOAD, {
              eventKey: `gate-${schemaId}`,
              schemaId,
            }),
          ]),
        ),
      );

      expect(read).toHaveLength(2);
      const gate = read.find((event) => event.kind === "gate.outcome");
      if (gate === undefined) throw new Error(`gate.outcome missing for ${schemaId}`);
      expect(gate.schemaId).toBe(schemaId);
      expect(gate.payload.tier).toBe("T2");
      expect(gate.payload.productTreeHash).toBe("1".repeat(40));
      expect(gate.payload.baseTreeHash).toBe("2".repeat(40));
      expect(gate.payload.toolchainHash).toBe("3".repeat(40));
    }
  });

  test("the capsule digest over parsed events equals canonical SHA-256 over the stored payloads including additive keys", () => {
    const parsed = requireOk(parseCapsuleEvents(eventsText(additiveSeedEvents())));

    const storedPayloads: readonly CapsulePayload[] = [
      payloadFor("capsule.opened"),
      PHASE_ADDITIVE_PAYLOAD,
      GATE_ADDITIVE_PAYLOAD,
    ];
    const strippedPayloads: readonly CapsulePayload[] = [
      payloadFor("capsule.opened"),
      { phaseId: "1", operation: "complete", outcome: "completed" },
      payloadFor("gate.outcome"),
    ];
    const expected = sha256CanonicalPayloads(storedPayloads);

    expect(capsuleDigest(parsed)).toBe(expected);
    expect(expected).not.toBe(sha256CanonicalPayloads(strippedPayloads));
  });
});

describe("AC-03 the delivered strict refusal table stays for additive-key fixtures", () => {
  type RefusalCase = {
    readonly name: string;
    readonly text: string;
    readonly code: CapsuleRefusalCode;
    readonly detailIncludes?: string;
  };

  const oversizedPayload: CapsulePayload = {
    ...GATE_ADDITIVE_PAYLOAD,
    padding: "x".repeat(CAPSULE_MAX_EVENT_PAYLOAD_BYTES + 1024),
  };

  const cases: readonly RefusalCase[] = [
    {
      name: "a known kind missing a required key such as gate.outcome without headSha",
      text: withTarget(
        envelopeOf(
          makeEvent(
            2,
            "gate.outcome",
            "verify",
            {
              gateSet: "default",
              gates: [{ gateId: "unit", verdict: "pass" }],
              tier: "T2",
            },
            { eventKey: "refusal-missing-head" },
          ),
        ),
      ),
      code: "capsule.invalid-vocabulary",
      detailIncludes: "headSha",
    },
    {
      name: "a non-object payload",
      text: withTarget({
        ...envelopeOf(
          makeEvent(2, "gate.outcome", "verify", GATE_ADDITIVE_PAYLOAD, {
            eventKey: "refusal-non-object",
          }),
        ),
        payload: ["not-an-object"],
      }),
      code: "capsule.invalid-vocabulary",
    },
    {
      name: "an unknown event kind",
      text: withTarget({
        ...envelopeOf(
          makeEvent(2, "gate.outcome", "verify", GATE_ADDITIVE_PAYLOAD, {
            eventKey: "refusal-unknown-kind",
          }),
        ),
        kind: "future.event",
      }),
      code: "capsule.invalid-vocabulary",
    },
    {
      name: "an unknown writer",
      text: withTarget({
        ...envelopeOf(
          makeEvent(2, "phase.transition", "phase", PHASE_ADDITIVE_PAYLOAD, {
            eventKey: "refusal-unknown-writer",
          }),
        ),
        writer: "future-writer",
      }),
      code: "capsule.invalid-vocabulary",
    },
    {
      name: "an unknown envelope key",
      text: withTarget({
        ...envelopeOf(
          makeEvent(2, "phase.transition", "phase", PHASE_ADDITIVE_PAYLOAD, {
            eventKey: "refusal-unknown-envelope",
          }),
        ),
        extraEnvelopeKey: "surprise",
      }),
      code: "capsule.malformed-line",
    },
    {
      name: "a non-contiguous sequence",
      text: withTarget(
        envelopeOf(
          makeEvent(3, "phase.transition", "phase", PHASE_ADDITIVE_PAYLOAD, {
            eventKey: "refusal-sequence-gap",
          }),
        ),
      ),
      code: "capsule.sequence-gap",
    },
    {
      name: "a payload over 4 KiB carrying an additive key",
      text: withTarget(
        envelopeOf(
          makeEvent(2, "gate.outcome", "verify", oversizedPayload, {
            eventKey: "refusal-payload-cap",
          }),
        ),
      ),
      code: "capsule.payload-cap",
    },
  ];

  test("every refusal case keeps its delivered capsule refusal code", () => {
    for (const entry of cases) {
      const result = parseCapsuleEvents(entry.text);
      expect(result.ok).toBe(false);
      if (result.ok) throw new Error(`${entry.name}: expected a refusal, parsed ok instead`);
      expect(result.code).toBe(entry.code);
      if (entry.detailIncludes !== undefined) {
        expect(result.detail).toContain(entry.detailIncludes);
      }
    }
  });

  test("a runtime append whose payload carries an undeclared key refuses with zero bytes written and unchanged file", () => {
    const tree = makeChangeTree({
      files: { "events.jsonl": eventsText(additiveSeedEvents()) },
    });
    try {
      const runtime = makeNodeRuntime(tree);
      const eventsFile = `${tree.folder}/events.jsonl`;
      const beforeBytes = readFileSync(eventsFile);
      const attempt = runtime.append({
        changeRef: CAPSULE_REF,
        workspaceChangesDirectory: tree.changes,
        writer: "verify",
        kind: "gate.outcome",
        eventKey: "acceptance-undeclared-append",
        payload: { ...payloadFor("gate.outcome"), futureKey: "preserve-me" },
        runId: "run-undeclared",
      });

      expect(attempt.ok).toBe(false);
      if (attempt.ok) throw new Error("expected the undeclared-key append to be refused");
      expect(attempt.code).toBe("capsule.invalid-vocabulary");
      expect(attempt.detail).toContain("undeclared payload key");
      expect(attempt.detail).toContain("futureKey");
      expect(readFileSync(eventsFile).equals(beforeBytes)).toBe(true);
    } finally {
      tree.cleanup();
    }
  });
});

describe("AC-08 concurrent appends serialize on the capsule lock with additive keys preserved", () => {
  test("TC-11 additive-key read while two appenders race preserves keys with contiguous sequences and no torn line", () => {
    const seedText = eventsText(additiveSeedEvents());
    const seedCount = additiveSeedEvents().length;
    const memory = makeMemoryFs({
      directories: DIRECTORIES,
      files: { [EVENTS]: seedText },
    });
    const base = memory.fs;

    let lockHeldAtRefusal = false;
    let bytesAtRefusal: string | undefined;
    let refusedBytesUnchanged = false;
    let readDuringRace: CapsuleReadResult | undefined;
    let racedResult: CapsuleAppendResult | undefined;
    let onAppend: (() => void) | undefined;

    const reentrant: CapsuleFileSystemFacts = {
      ...base,
      appendFile: (path, text) => {
        const hook = onAppend;
        onAppend = undefined;
        hook?.();
        base.appendFile(path, text);
      },
    };

    const patientLock: CapsuleLockScheduler = {
      sleep: () => undefined,
      maxAttempts: 8,
      retryMs: 1,
    };
    const oneShotLock: CapsuleLockScheduler = {
      sleep: () => undefined,
      maxAttempts: 1,
      retryMs: 1,
    };

    const writerA = createCapsuleFileRuntime({
      changesDirectory: CHANGES,
      fs: reentrant,
      nowIso: () => CAPSULE_NOW,
      lock: patientLock,
      rules: capsuleRules,
    });
    const writerB = createCapsuleFileRuntime({
      changesDirectory: CHANGES,
      fs: base,
      nowIso: () => CAPSULE_NOW,
      lock: oneShotLock,
      rules: capsuleRules,
    });
    const reader = createCapsuleFileRuntime({
      changesDirectory: CHANGES,
      fs: base,
      nowIso: () => CAPSULE_NOW,
      lock: patientLock,
      rules: capsuleRules,
    });

    const requestB = {
      changeRef: CAPSULE_REF,
      workspaceChangesDirectory: CHANGES,
      writer: "step",
      kind: "step.done",
      eventKey: "acceptance-race-b",
      payload: { step: "PH-01-S01", phase: "PH-01", role: "acceptance-author" },
      runId: "run-race-b",
    } as const;

    onAppend = () => {
      lockHeldAtRefusal = memory.files.has(LOCK);
      readDuringRace = reader.read(CAPSULE_REF);
      bytesAtRefusal = memory.files.get(EVENTS);
      racedResult = writerB.append(requestB);
      refusedBytesUnchanged = memory.files.get(EVENTS) === bytesAtRefusal;
    };

    const first = writerA.append({
      changeRef: CAPSULE_REF,
      workspaceChangesDirectory: CHANGES,
      writer: "phase",
      kind: "phase.transition",
      eventKey: "acceptance-race-a",
      payload: { phaseId: "PH-01", operation: "complete", outcome: "landed" },
      runId: "run-race-a",
    });

    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error(first.detail);
    expect(first.appended).toBe(true);
    expect(first.sequence).toBe(seedCount + 1);

    expect(lockHeldAtRefusal).toBe(true);
    if (readDuringRace === undefined) throw new Error("the concurrent read did not run");
    const eventsDuringRace = requireOk(readDuringRace);
    expect(eventsDuringRace).toHaveLength(seedCount);
    assertAdditivePreserved(eventsDuringRace);

    if (racedResult === undefined) throw new Error("the racing appender did not run");
    expect(racedResult.ok).toBe(false);
    if (racedResult.ok) throw new Error("expected the racing appender to lose the held lock");
    expect(racedResult.code).toBe("state.lock.busy");
    expect(racedResult.retryable).toBe(true);
    expect(refusedBytesUnchanged).toBe(true);
    expect(bytesAtRefusal).toBe(seedText);
    expect(memory.files.get(LOCK)).toBeUndefined();

    const retry = writerB.append(requestB);
    expect(retry.ok).toBe(true);
    if (!retry.ok) throw new Error(retry.detail);
    expect(retry.appended).toBe(true);
    expect(retry.sequence).toBe(seedCount + 2);

    const finalText = memory.files.get(EVENTS) ?? "";
    expect(finalText.endsWith("\n")).toBe(true);
    const lines = finalText.split("\n").filter((line) => line.length > 0);
    expect(lines).toHaveLength(seedCount + 2);
    for (const line of lines) {
      expect(() => JSON.parse(line)).not.toThrow();
    }

    const parsed = requireOk(parseCapsuleEvents(finalText));
    expect(parsed.map((event) => event.sequence)).toEqual(
      Array.from({ length: seedCount + 2 }, (_, index) => index + 1),
    );
    const eventKeys = parsed.map((event) => event.eventKey);
    expect(new Set(eventKeys).size).toBe(eventKeys.length);
    expect(eventKeys.filter((key) => key === "acceptance-race-a")).toHaveLength(1);
    expect(eventKeys.filter((key) => key === "acceptance-race-b")).toHaveLength(1);
    for (const seed of additiveSeedEvents()) {
      expect(eventKeys.filter((key) => key === seed.eventKey)).toHaveLength(1);
    }
    assertAdditivePreserved(parsed);
  });

  test("TC-11 a held-lock appender refuses state.lock.busy retryable with zero bytes written and lands once after release", () => {
    const seedText = eventsText(additiveSeedEvents());
    const seedCount = additiveSeedEvents().length;
    const memory = makeMemoryFs({
      directories: DIRECTORIES,
      files: { [EVENTS]: seedText },
    });
    memory.files.set(LOCK, "held\n");

    const waits: number[] = [];
    const runtime = createCapsuleFileRuntime({
      changesDirectory: CHANGES,
      fs: memory.fs,
      nowIso: () => CAPSULE_NOW,
      lock: {
        sleep: (milliseconds) => waits.push(milliseconds),
        maxAttempts: 4,
        retryMs: 7,
      },
      rules: capsuleRules,
    });

    const request = {
      changeRef: CAPSULE_REF,
      workspaceChangesDirectory: CHANGES,
      writer: "phase",
      kind: "phase.transition",
      eventKey: "acceptance-held-lock",
      payload: { phaseId: "PH-01", operation: "complete", outcome: "landed" },
      runId: "run-held-lock",
    } as const;

    const refused = runtime.append(request);
    expect(refused.ok).toBe(false);
    if (refused.ok) throw new Error("expected the held-lock append to be refused");
    expect(refused.code).toBe("state.lock.busy");
    expect(refused.retryable).toBe(true);
    expect(waits).toEqual([7, 7, 7]);
    expect(memory.files.get(EVENTS)).toBe(seedText);

    memory.files.delete(LOCK);

    const landed = runtime.append(request);
    expect(landed.ok).toBe(true);
    if (!landed.ok) throw new Error(landed.detail);
    expect(landed.appended).toBe(true);
    expect(landed.sequence).toBe(seedCount + 1);

    const landedText = memory.files.get(EVENTS) ?? "";
    const duplicate = runtime.append(request);
    expect(duplicate.ok).toBe(true);
    if (!duplicate.ok) throw new Error(duplicate.detail);
    expect(duplicate.appended).toBe(false);
    expect(duplicate.reason).toBe("duplicate");
    expect(memory.files.get(EVENTS)).toBe(landedText);

    const parsed = requireOk(parseCapsuleEvents(landedText));
    expect(parsed.map((event) => event.sequence)).toEqual(
      Array.from({ length: seedCount + 1 }, (_, index) => index + 1),
    );
    expect(parsed.filter((event) => event.eventKey === request.eventKey)).toHaveLength(1);
    assertAdditivePreserved(parsed);
  });

  test("TC-11 an undeclared-key append racing a read is refused with unchanged bytes and additive keys preserved", () => {
    const seedText = eventsText(additiveSeedEvents());
    const memory = makeMemoryFs({
      directories: DIRECTORIES,
      files: { [EVENTS]: seedText },
    });
    const base = memory.fs;

    let readDuringAppend: CapsuleReadResult | undefined;
    const writesToEvents: string[] = [];
    const reader = createCapsuleFileRuntime({
      changesDirectory: CHANGES,
      fs: base,
      nowIso: () => CAPSULE_NOW,
      lock: { sleep: () => undefined, maxAttempts: 1, retryMs: 1 },
      rules: capsuleRules,
    });
    const observing: CapsuleFileSystemFacts = {
      ...base,
      exists: (path) => {
        if (path === CHANGES && readDuringAppend === undefined) {
          readDuringAppend = reader.read(CAPSULE_REF);
        }
        return base.exists(path);
      },
      appendFile: (path, text) => {
        if (path === EVENTS) writesToEvents.push(path);
        base.appendFile(path, text);
      },
      writeFile: (path, text) => {
        if (path === EVENTS) writesToEvents.push(path);
        base.writeFile(path, text);
      },
    };
    const runtime = createCapsuleFileRuntime({
      changesDirectory: CHANGES,
      fs: observing,
      nowIso: () => CAPSULE_NOW,
      lock: { sleep: () => undefined, maxAttempts: 4, retryMs: 7 },
      rules: capsuleRules,
    });

    const rejected = runtime.append({
      changeRef: CAPSULE_REF,
      workspaceChangesDirectory: CHANGES,
      writer: "verify",
      kind: "gate.outcome",
      eventKey: "acceptance-undeclared-race",
      payload: { ...payloadFor("gate.outcome"), futureKey: "preserve-me" },
      runId: "run-undeclared-race",
    });

    expect(rejected.ok).toBe(false);
    if (rejected.ok) throw new Error("expected the undeclared-key append to be refused");
    expect(rejected.code).toBe("capsule.invalid-vocabulary");
    expect(rejected.detail).toContain("undeclared payload key");
    expect(rejected.detail).toContain("futureKey");

    expect(writesToEvents).toEqual([]);
    expect(memory.files.get(EVENTS)).toBe(seedText);
    expect(memory.files.has(LOCK)).toBe(false);

    if (readDuringAppend === undefined) throw new Error("the concurrent read did not run");
    assertAdditivePreserved(requireOk(readDuringAppend));
    assertAdditivePreserved(requireOk(reader.read(CAPSULE_REF)));
  });
});
