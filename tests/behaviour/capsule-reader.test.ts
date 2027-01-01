/**
 * TC-CAP-003 — append-only reader guards.
 *
 * A torn tail, a duplicate key, a sequence gap, a post-close line, and CRLF
 * framing are classified refusals with zero bytes written. No repair surface
 * exists on the runtime.
 */
import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import {
  CAPSULE_ACCEPTED_SCHEMA_IDS,
  CAPSULE_EVENT_KINDS,
  CAPSULE_MAX_EVENT_PAYLOAD_BYTES,
  CAPSULE_PAYLOAD_FIELDS,
  CAPSULE_SCHEMA_ID,
  CAPSULE_WRITERS,
  type CapsuleEvent,
  type CapsuleEventKind,
  type CapsulePayload,
  type CapsuleReadResult,
  type CapsuleRefusalCode,
  type CapsuleWriter,
} from "../../packages/core/src/contracts/index";
import {
  capsuleDigest,
  parseCapsuleEvents,
  payloadFieldViolations,
} from "../../packages/core/src/domain/capsule";
import {
  CAPSULE_REF,
  eventsText,
  makeChangeTree,
  makeEvent,
  makeNodeRuntime,
  payloadFor,
  writerFor,
} from "../fixtures/capsule/harness";

const validEvents = (): readonly CapsuleEvent[] => {
  const kinds: readonly CapsuleEventKind[] = [
    "capsule.opened",
    "phase.transition",
    "commit.landed",
    "gate.outcome",
    "review.verdict",
  ];
  return kinds.map((kind, index) =>
    makeEvent(index + 1, kind, writerFor(kind) as CapsuleWriter, payloadFor(kind)),
  );
};

const stat = (file: string): { hash: string; size: number; mtimeMs: number } => {
  const text = readFileSync(file, "utf8");
  return {
    hash: createHash("sha256").update(text).digest("hex"),
    size: statSync(file).size,
    mtimeMs: statSync(file).mtimeMs,
  };
};

const withFixture = (text: string) => {
  const tree = makeChangeTree();
  const file = `${tree.folder}/events.jsonl`;
  writeFileSync(file, text);
  return { tree, file, runtime: makeNodeRuntime(tree) };
};

describe("TC-CAP-003 append-only reader guards", () => {
  test("the valid five-event control parses 1..5", () => {
    const report = parseCapsuleEvents(eventsText(validEvents()));
    expect(report.ok).toBe(true);
    if (report.ok) expect(report.events.map((event) => event.sequence)).toEqual([1, 2, 3, 4, 5]);
  });

  test("a dropped final LF is a torn tail and the bytes are unchanged", () => {
    const fixture = withFixture(eventsText(validEvents()).slice(0, -1));
    try {
      const before = stat(fixture.file);
      const report = fixture.runtime.read(CAPSULE_REF);
      expect(report.ok).toBe(false);
      if (!report.ok) expect(report.code).toBe("capsule.torn-tail");
      expect(stat(fixture.file)).toEqual(before);
    } finally {
      fixture.tree.cleanup();
    }
  });

  test("a mid-JSON tear is a torn tail", () => {
    const text = eventsText(validEvents());
    const fixture = withFixture(text.slice(0, text.length - 12));
    try {
      const report = fixture.runtime.read(CAPSULE_REF);
      expect(report.ok).toBe(false);
      if (!report.ok) expect(report.code).toBe("capsule.torn-tail");
    } finally {
      fixture.tree.cleanup();
    }
  });

  test("a duplicate event key is named", () => {
    const events = validEvents();
    const duplicated = [
      ...events,
      makeEvent(6, "review.verdict", "closeout", payloadFor("review.verdict"), {
        eventKey: (events[2] as CapsuleEvent).eventKey,
      }),
    ];
    const report = parseCapsuleEvents(eventsText(duplicated));
    expect(report.ok).toBe(false);
    if (!report.ok) {
      expect(report.code).toBe("capsule.duplicate-key");
      expect(report.line).toBe(6);
    }
  });

  test("a sequence gap and a sequence repeat are invalid", () => {
    const events = validEvents();
    const gap = events.map((event, index) =>
      index >= 2 ? { ...event, sequence: event.sequence + 1 } : event,
    );
    const gapReport = parseCapsuleEvents(eventsText(gap));
    expect(gapReport.ok).toBe(false);
    if (!gapReport.ok) expect(gapReport.code).toBe("capsule.sequence-gap");
    const repeat = [events[0], events[1], events[1], events[2]] as CapsuleEvent[];
    const repeatReport = parseCapsuleEvents(eventsText(repeat));
    expect(repeatReport.ok).toBe(false);
    if (!repeatReport.ok) expect(repeatReport.code).toBe("capsule.sequence-gap");
  });

  test("a line after capsule.closed is refused", () => {
    const events = validEvents();
    const closed = [
      ...events,
      makeEvent(6, "capsule.closed", "closeout", payloadFor("capsule.closed")),
    ];
    const report = parseCapsuleEvents(
      eventsText([...closed, makeEvent(7, "commit.landed", "commit", payloadFor("commit.landed"))]),
    );
    expect(report.ok).toBe(false);
    if (!report.ok) {
      expect(report.code).toBe("capsule.post-close");
      expect(report.line).toBe(7);
    }
  });

  test("CRLF framing is rejected as a framing violation", () => {
    const crlf = eventsText(validEvents()).replace(/\n/g, "\r\n");
    const report = parseCapsuleEvents(crlf);
    expect(report.ok).toBe(false);
    if (!report.ok) expect(report.code).toBe("capsule.malformed-line");
  });

  test("an append to every invalid fixture is refused with zero bytes written", () => {
    const events = validEvents();
    const cases: readonly string[] = [
      eventsText(events).slice(0, -1),
      eventsText([
        ...events.slice(0, 4),
        makeEvent(6, "review.verdict", "closeout", payloadFor("review.verdict")),
      ]),
      eventsText([
        ...events,
        makeEvent(6, "capsule.closed", "closeout", payloadFor("capsule.closed")),
      ]) + eventsText([makeEvent(7, "commit.landed", "commit", payloadFor("commit.landed"))]),
      eventsText(events).replace(/\n/g, "\r\n"),
    ];
    for (const text of cases) {
      const fixture = withFixture(text);
      try {
        const before = stat(fixture.file);
        const attempt = fixture.runtime.append({
          changeRef: CAPSULE_REF,
          workspaceChangesDirectory: fixture.tree.changes,
          writer: "commit",
          kind: "commit.landed",
          eventKey: "new-key",
          payload: { commitSha: "b".repeat(40) },
          runId: "run-0001",
        });
        expect(attempt.ok).toBe(false);
        expect(stat(fixture.file)).toEqual(before);
      } finally {
        fixture.tree.cleanup();
      }
    }
  });

  test("no truncate, repair, rewrite, or compaction surface is exported", () => {
    const tree = makeChangeTree();
    try {
      const runtime = makeNodeRuntime(tree);
      const names = Object.keys(runtime).sort();
      expect(names).toEqual([
        "append",
        "close",
        "ensureCandidates",
        "listReviewArtifacts",
        "read",
        "readCandidateDocuments",
        "readCandidates",
        "resolve",
      ]);
      for (const name of names) {
        expect(/truncate|repair|rewrite|compact|reorder/i.test(name)).toBe(false);
      }
      expect(CAPSULE_EVENT_KINDS.length).toBe(19);
    } finally {
      tree.cleanup();
    }
  });
});

describe("GH-527 additive payload keys on read", () => {
  const GATE_ADDITIVE: CapsulePayload = {
    ...payloadFor("gate.outcome"),
    tier: "T2",
    productTreeHash: "1".repeat(40),
    baseTreeHash: "2".repeat(40),
    toolchainHash: "3".repeat(40),
    futureKey: "preserve-me",
  };
  const PHASE_ADDITIVE: CapsulePayload = {
    ...payloadFor("phase.transition"),
    tier: "T2",
    additiveNote: "preserve-me",
  };

  const additiveEvents = (): readonly CapsuleEvent[] => [
    makeEvent(1, "capsule.opened", "contract", payloadFor("capsule.opened"), {
      eventKey: "opened-additive",
    }),
    makeEvent(2, "phase.transition", "phase", PHASE_ADDITIVE, {
      eventKey: "phase-additive",
    }),
    makeEvent(3, "gate.outcome", "verify", GATE_ADDITIVE, {
      eventKey: "gate-additive",
    }),
  ];

  const requireOk = (result: CapsuleReadResult): readonly CapsuleEvent[] => {
    if (!result.ok) throw new Error(`expected a parsed capsule, received ${result.code}`);
    return result.events;
  };

  const canonicalJson = (value: unknown): string => {
    if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
    if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(",")}}`;
  };

  test("additive keys on gate.outcome and phase.transition are accepted and preserved with the digest", () => {
    const parsed = requireOk(parseCapsuleEvents(eventsText(additiveEvents())));
    expect(parsed).toHaveLength(3);

    const gate = parsed.find((event) => event.kind === "gate.outcome");
    if (gate === undefined) throw new Error("gate.outcome missing");
    expect(gate.payload.gateSet).toBe("default");
    expect(gate.payload.headSha).toBe("a".repeat(40));
    expect(gate.payload.tier).toBe("T2");
    expect(gate.payload.productTreeHash).toBe("1".repeat(40));
    expect(gate.payload.baseTreeHash).toBe("2".repeat(40));
    expect(gate.payload.toolchainHash).toBe("3".repeat(40));
    expect(gate.payload.futureKey).toBe("preserve-me");

    const phase = parsed.find((event) => event.kind === "phase.transition");
    if (phase === undefined) throw new Error("phase.transition missing");
    expect(phase.payload.phaseId).toBe("1");
    expect(phase.payload.operation).toBe("complete");
    expect(phase.payload.outcome).toBe("completed");
    expect(phase.payload.tier).toBe("T2");
    expect(phase.payload.additiveNote).toBe("preserve-me");

    const expectedDigest = createHash("sha256")
      .update(canonicalJson([payloadFor("capsule.opened"), PHASE_ADDITIVE, GATE_ADDITIVE] as const))
      .digest("hex");
    expect(capsuleDigest(parsed)).toBe(expectedDigest);
  });

  test("v1, v2, v3, v4 and v5 schema ids all accept additive payload keys", () => {
    for (const schemaId of [
      "delivery.capsule.event.v1",
      "delivery.capsule.event.v2",
      "delivery.capsule.event.v3",
      "delivery.capsule.event.v4",
      "delivery.capsule.event.v5",
    ] as const) {
      const parsed = requireOk(
        parseCapsuleEvents(
          eventsText([
            makeEvent(1, "capsule.opened", "contract", payloadFor("capsule.opened"), {
              eventKey: `opened-${schemaId}`,
              schemaId,
            }),
            makeEvent(2, "gate.outcome", "verify", GATE_ADDITIVE, {
              eventKey: `gate-${schemaId}`,
              schemaId,
            }),
          ]),
        ),
      );
      const gate = parsed.find((event) => event.kind === "gate.outcome");
      if (gate === undefined) throw new Error(`gate.outcome missing for ${schemaId}`);
      expect(gate.schemaId).toBe(schemaId);
      expect(gate.payload.tier).toBe("T2");
    }
  });

  test("malformed and over-cap additive-key events keep their delivered refusal codes", () => {
    const opened = makeEvent(1, "capsule.opened", "contract", payloadFor("capsule.opened"));
    const baseGate = makeEvent(2, "gate.outcome", "verify", GATE_ADDITIVE);
    const withGate = (overrides: Record<string, unknown>): string =>
      `${JSON.stringify(opened)}\n${JSON.stringify({ ...baseGate, ...overrides })}\n`;

    const cases: readonly {
      readonly name: string;
      readonly text: string;
      readonly code: CapsuleRefusalCode;
      readonly detailIncludes?: string;
    }[] = [
      {
        name: "missing required headSha",
        text: withGate({
          payload: {
            gateSet: "default",
            gates: [{ gateId: "unit", verdict: "pass" }],
            tier: "T2",
          },
        }),
        code: "capsule.invalid-vocabulary",
        detailIncludes: "headSha",
      },
      {
        name: "non-object payload",
        text: withGate({ payload: ["not-an-object"] }),
        code: "capsule.invalid-vocabulary",
      },
      {
        name: "unknown kind",
        text: withGate({ kind: "future.event" }),
        code: "capsule.invalid-vocabulary",
      },
      {
        name: "unknown envelope key",
        text: withGate({ extraEnvelopeKey: "surprise" }),
        code: "capsule.malformed-line",
      },
      {
        name: "sequence gap",
        text: withGate({ sequence: 3 }),
        code: "capsule.sequence-gap",
      },
      {
        name: "over-cap payload with additive key",
        text: withGate({
          payload: {
            ...GATE_ADDITIVE,
            padding: "x".repeat(CAPSULE_MAX_EVENT_PAYLOAD_BYTES + 1024),
          },
        }),
        code: "capsule.payload-cap",
      },
    ];

    for (const entry of cases) {
      const report = parseCapsuleEvents(entry.text);
      expect(report.ok).toBe(false);
      if (report.ok) continue;
      expect(`${entry.name}:${report.code}`).toBe(`${entry.name}:${entry.code}`);
      if (entry.detailIncludes !== undefined) {
        expect(report.detail).toContain(entry.detailIncludes);
      }
    }
  });

  test("a strict append with an undeclared payload key refuses and leaves the file byte-identical", () => {
    const fixture = withFixture(eventsText(additiveEvents()));
    try {
      const before = stat(fixture.file);
      const attempt = fixture.runtime.append({
        changeRef: CAPSULE_REF,
        workspaceChangesDirectory: fixture.tree.changes,
        writer: "verify",
        kind: "gate.outcome",
        eventKey: "new-additive-append",
        payload: { ...payloadFor("gate.outcome"), futureKey: "preserve-me" },
        runId: "run-0002",
      });
      expect(attempt.ok).toBe(false);
      if (!attempt.ok) {
        expect(attempt.code).toBe("capsule.invalid-vocabulary");
        expect(attempt.detail).toContain("undeclared payload key");
        expect(attempt.detail).toContain("futureKey");
      }
      expect(stat(fixture.file)).toEqual(before);
    } finally {
      fixture.tree.cleanup();
    }
  });
});

// ===========================================================================
// GH-340 TC-10 additive trackerIdentity on closeout.step and step.done.
// ===========================================================================

const GH340_CAPSULE_TRACKER_IDENTITY = {
  kind: "jira",
  host: "jira.example.test",
  scope: "OPS",
  repositoryId: "repo-alpha",
} as const;

describe("GH-340 TC-10 additive trackerIdentity payload compatibility", () => {
  test("schema constants, event kinds and writers stay unchanged while optional trackerIdentity is declared", () => {
    expect(CAPSULE_SCHEMA_ID).toBe("delivery.capsule.event.v5");
    expect([...CAPSULE_ACCEPTED_SCHEMA_IDS]).toEqual([
      "delivery.capsule.event.v1",
      "delivery.capsule.event.v2",
      "delivery.capsule.event.v3",
      "delivery.capsule.event.v4",
      "delivery.capsule.event.v5",
      "delivery.capsule.event.v6",
    ]);
    expect(CAPSULE_EVENT_KINDS).toHaveLength(19);
    expect(CAPSULE_WRITERS).toHaveLength(9);
    expect(CAPSULE_WRITERS).toContain("dispatch");
    expect([...CAPSULE_PAYLOAD_FIELDS["closeout.step"].required]).toEqual(["stepId", "outcome"]);
    expect([...CAPSULE_PAYLOAD_FIELDS["step.done"].required]).toEqual(["step", "phase", "role"]);
    expect([...CAPSULE_PAYLOAD_FIELDS["closeout.step"].optional]).toContain("trackerIdentity");
    expect([...CAPSULE_PAYLOAD_FIELDS["step.done"].optional]).toContain("trackerIdentity");
  });

  test("strict append field validation accepts trackerIdentity on the two kinds and keeps required fields enforced", () => {
    expect(
      payloadFieldViolations("closeout.step", {
        stepId: "capsule",
        outcome: "applied",
        trackerIdentity: GH340_CAPSULE_TRACKER_IDENTITY,
      }),
    ).toEqual([]);
    expect(
      payloadFieldViolations("step.done", {
        step: "PH-01-S01",
        phase: "PH-01",
        role: "acceptance-author",
        trackerIdentity: GH340_CAPSULE_TRACKER_IDENTITY,
      }),
    ).toEqual([]);
    expect(
      payloadFieldViolations("closeout.step", { stepId: "capsule", outcome: "applied" }),
    ).toEqual([]);
    expect(
      payloadFieldViolations("step.done", {
        step: "PH-02-S01",
        phase: "PH-02",
        role: "coder",
      }),
    ).toEqual([]);
    // The additive field is not admitted on any other event kind and never
    // substitutes for a required payload field.
    expect(
      payloadFieldViolations("commit.landed", {
        commitSha: "a".repeat(40),
        trackerIdentity: GH340_CAPSULE_TRACKER_IDENTITY,
      }),
    ).toEqual(["undeclared payload key trackerIdentity"]);
    expect(
      payloadFieldViolations("closeout.step", {
        stepId: "capsule",
        trackerIdentity: GH340_CAPSULE_TRACKER_IDENTITY,
      }),
    ).toEqual(["missing required payload key outcome"]);
  });

  test("v1-v5 events parse closeout.step and step.done with optional trackerIdentity while old events stay unchanged", () => {
    for (const schemaId of CAPSULE_ACCEPTED_SCHEMA_IDS) {
      const oldStepPayload = { stepId: "ticket", outcome: "applied" };
      const newStepPayload = {
        stepId: "capsule",
        outcome: "applied",
        trackerIdentity: GH340_CAPSULE_TRACKER_IDENTITY,
      };
      const newDonePayload = {
        step: "PH-01-S01",
        phase: "PH-01",
        role: "acceptance-author",
        trackerIdentity: GH340_CAPSULE_TRACKER_IDENTITY,
      };
      const events = [
        makeEvent(1, "capsule.opened", "contract", payloadFor("capsule.opened"), {
          eventKey: `gh340-open-${schemaId}`,
          schemaId,
        }),
        makeEvent(2, "closeout.step", "closeout", oldStepPayload, {
          eventKey: `gh340-old-closeout-${schemaId}`,
          schemaId,
        }),
        makeEvent(3, "closeout.step", "closeout", newStepPayload, {
          eventKey: `gh340-new-closeout-${schemaId}`,
          schemaId,
        }),
        makeEvent(4, "step.done", "step", newDonePayload, {
          eventKey: `gh340-new-done-${schemaId}`,
          schemaId,
        }),
      ];
      const parsed = parseCapsuleEvents(eventsText(events));
      expect(parsed.ok, schemaId).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.events).toHaveLength(4);
      for (const event of parsed.events) expect(event.schemaId).toBe(schemaId);
      const oldStep = parsed.events[1];
      expect(oldStep?.payload).toEqual(oldStepPayload);
      expect(Object.hasOwn(oldStep?.payload ?? {}, "trackerIdentity")).toBe(false);
      expect(parsed.events[2]?.payload.trackerIdentity).toEqual(GH340_CAPSULE_TRACKER_IDENTITY);
      expect(parsed.events[3]?.payload.trackerIdentity).toEqual(GH340_CAPSULE_TRACKER_IDENTITY);
    }
  });
});

// ===========================================================================
// GH-557 — the reader accepts the v6 envelope beside v1–v5 and refuses an
// unknown later envelope.
// ===========================================================================
import {
  buildCapsulePauseFrame,
  buildCapsuleResumeFrame,
} from "../../packages/core/src/domain/capsule";

describe("GH-557 the reader accepts the v6 pause frames beside v1–v5", () => {
  test("v6 pause and resumed frames parse with their payloads beside delivered v1–v5 events", () => {
    const pause = buildCapsulePauseFrame({
      workItemRef: CAPSULE_REF,
      runId: "run-gh557",
      sequence: 2,
      occurredAt: "2027-01-05T03:00:00.000Z",
      cause: "owner-hold",
      startedAt: "2027-01-05T03:00:00.000Z",
      episodeId: "pause-GH-240-e1",
    });
    const resumed = buildCapsuleResumeFrame({
      workItemRef: CAPSULE_REF,
      runId: "run-gh557",
      sequence: 3,
      occurredAt: "2027-01-05T05:00:00.000Z",
      episodeId: "pause-GH-240-e1",
      endedAt: "2027-01-05T05:00:00.000Z",
      resumedBy: "window-end",
      preservation: "preserved",
    });
    const text = eventsText([
      makeEvent(1, "capsule.opened", "closeout", payloadFor("capsule.opened")),
      pause,
      resumed,
    ]);
    const read = parseCapsuleEvents(text);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.events.map((event) => event.schemaId)).toEqual([
      "delivery.capsule.event.v1",
      "delivery.capsule.event.v6",
      "delivery.capsule.event.v6",
    ]);
    expect(read.events[1]?.kind).toBe("delivery.paused");
    expect(read.events[1]?.writer).toBe("dispatch");
    expect(read.events[1]?.payload).toEqual(pause.payload);
    expect(read.events[2]?.kind).toBe("delivery.resumed");
    expect(read.events[2]?.payload).toEqual(resumed.payload);
  });

  test("an envelope beyond the accepted set is refused", () => {
    const event = makeEvent(1, "capsule.opened", "closeout", payloadFor("capsule.opened"), {
      schemaId: "delivery.capsule.event.v7",
    });
    const read = parseCapsuleEvents(eventsText([event]));
    expect(read.ok).toBe(false);
    if (read.ok) return;
    expect(read.code).toBe("capsule.malformed-line");
    expect(read.detail).toBe("the schema id is not an accepted capsule event schema");
  });
});
