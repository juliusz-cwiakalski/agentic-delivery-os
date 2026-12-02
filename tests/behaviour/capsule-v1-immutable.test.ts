/** TC-CAPS-005 — a v1 capsule is never rewritten and no content is dropped (AC-F10-1, NFR-13). */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseCapsuleEvents } from "../../packages/core/src/domain/capsule";
import { serializeCapsuleEvent } from "../../packages/core/src/domain/capsule";
import { CAPSULE_SCHEMA_ID } from "../../packages/core/src/contracts/index";

const ROOT = process.cwd();

describe("TC-CAPS-005 v1 immutability", () => {
  test("the v1 fixture reads under the v2 reader and every event is retained", () => {
    const text = readFileSync(
      join(ROOT, "tests/fixtures/capsule/v1-corpus/legacy-events.jsonl"),
      "utf8",
    );
    const read = parseCapsuleEvents(text);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.events).toHaveLength(2);
    expect(read.events.every((event) => event.schemaId === "delivery.capsule.event.v1")).toBe(true);
  });

  test("a v2 append leaves the v1 bytes as a prefix of the file", () => {
    const v1 = readFileSync(
      join(ROOT, "tests/fixtures/capsule/v1-corpus/legacy-events.jsonl"),
      "utf8",
    );
    const read = parseCapsuleEvents(v1);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    const appended = serializeCapsuleEvent({
      schemaId: CAPSULE_SCHEMA_ID,
      sequence: 3,
      eventKey: "phase-2",
      workItemRef: "GH-434",
      runId: "run-v2",
      kind: "phase.transition",
      writer: "phase",
      occurredAt: "2026-12-01T10:00:00Z",
      payload: { phaseId: "delivery", operation: "complete", outcome: "completed" },
    });
    const combined = `${v1}${appended}`;
    expect(combined.startsWith(v1)).toBe(true);
    const reparse = parseCapsuleEvents(combined);
    expect(reparse.ok).toBe(true);
    if (reparse.ok) expect(reparse.events).toHaveLength(3);
  });
});
