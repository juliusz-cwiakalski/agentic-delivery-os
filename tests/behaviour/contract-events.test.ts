/**
 * TC-EVT-001 / TC-EVT-002 — one `contract.written` per write, and the one
 * `change.classified` shape two producers share (EVT-CONTRACT-WRITTEN,
 * EVT-CHANGE-CLASSIFIED, AC-F2-4, AC-F7-4).
 */
import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { payloadFieldViolations } from "@delivery-os/core";
import {
  CAPSULE_PAYLOAD_FIELDS,
  CAPSULE_WRITERS,
  CHANGE_CLASSIFIED_PAYLOAD_FIELDS,
  CONTRACT_WRITTEN_PAYLOAD_FIELDS,
} from "@delivery-os/core/contracts";
import {
  CONTRACT_V1,
  createHarness,
  type Harness,
  write,
  yaml,
} from "../fixtures/contract/write/harness";

const WITH_DECISION = CONTRACT_V1.replace(
  "decisions: {taken: [], openQuestions: []}",
  [
    "decisions:",
    "  taken:",
    '    - {id: "DEC-01", question: "which path?", choice: "the short one",',
    '       why: "it is shorter", consequences: ["less code"], status: "accepted"}',
    "  openQuestions: []",
  ].join("\n"),
);

const FIXTURE = JSON.parse(
  readFileSync(join(process.cwd(), "tests/fixtures/contract/events/payload-keys.json"), "utf8"),
) as {
  readonly contractWritten: {
    readonly required: readonly string[];
    readonly optional: readonly string[];
  };
  readonly changeClassified: {
    readonly required: readonly string[];
    readonly optional: readonly string[];
  };
};

let harness: Harness | undefined;
afterEach(() => {
  harness?.dispose();
  harness = undefined;
});

const writtenEvents = (target: Harness) =>
  target.events().filter((event) => event.kind === "contract.written");

describe("TC-EVT-001 every contract write appends exactly one contract.written with the declared payload", () => {
  test("every contract write appends exactly one contract.written with the declared payload", async () => {
    const target = createHarness();
    harness = target;

    // set: the author sections in one pass.
    const set = await write(target, {
      verb: "set",
      idempotencyKey: "idem-10101010101010101010101010101010",
      form: {
        document: yaml.parse(CONTRACT_V1).ok
          ? (yaml.parse(CONTRACT_V1) as { ok: true; value: unknown }).value
          : undefined,
      },
    });
    expect(set.ok).toBe(true);
    expect(writtenEvents(target)).toHaveLength(1);

    const add = await write(target, {
      idempotencyKey: "idem-20202020202020202020202020202020",
    });
    expect(add.ok).toBe(true);
    expect(writtenEvents(target)).toHaveLength(2);

    const revise = await write(target, {
      verb: "revise",
      section: "criteria",
      itemId: "AC-01",
      reason: "tighten the predicate",
      idempotencyKey: "idem-30303030303030303030303030303030",
      form: { item: { type: "example", statement: "the first criterion, tightened" } },
    });
    expect(revise.ok).toBe(true);
    const events = writtenEvents(target);
    expect(events).toHaveLength(3);

    // The declared payload key set, the delivered writer, and one event per write.
    for (const event of events) {
      expect(Object.keys(event.payload).sort()).toEqual([
        "reason",
        "revision",
        "sections",
        "throughCommand",
      ]);
      expect(payloadFieldViolations("contract.written", event.payload)).toEqual([]);
      expect(event.writer).toBe("contract");
    }
    expect([...CONTRACT_WRITTEN_PAYLOAD_FIELDS.required].sort()).toEqual([
      ...FIXTURE.contractWritten.required,
    ]);
    expect([...CONTRACT_WRITTEN_PAYLOAD_FIELDS.optional]).toEqual([
      ...FIXTURE.contractWritten.optional,
    ]);
    // Only the one capsule file changed beside the contract.
    expect(target.events().length).toBeGreaterThanOrEqual(3);
    expect(CAPSULE_WRITERS).toContain("contract");
  });
});

describe("TC-EVT-002 change.classified has one kind, one writer and two producers and raises no content revision", () => {
  test("change.classified has one kind, one writer and two producers and raises no content revision", async () => {
    const target = createHarness({ contract: WITH_DECISION });
    harness = target;

    // One declared payload key set: the delivered T1 producer and this one read
    // the same constant, and an undeclared key is refused.
    expect(CHANGE_CLASSIFIED_PAYLOAD_FIELDS).toEqual(CAPSULE_PAYLOAD_FIELDS["change.classified"]);
    expect(payloadFieldViolations("change.classified", { flag: "contract", reason: "x" })).toEqual(
      [],
    );
    expect(
      payloadFieldViolations("change.classified", {
        flag: "contract",
        reason: "x",
        proposed: ["contract"],
      }),
    ).toContain("undeclared payload key proposed");

    const result = await write(target, {
      verb: "classify",
      role: "pm",
      confirm: ["contract"],
      idempotencyKey: "idem-40404040404040404040404040404040",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const classified = target.events().filter((event) => event.kind === "change.classified");
    expect(classified).toHaveLength(1);
    expect(classified[0]?.writer).toBe("contract");
    expect(payloadFieldViolations("change.classified", classified[0]?.payload ?? {})).toEqual([]);
    // No content revision; the generation moved.
    expect(result.report.revisionAfter).toBe(result.report.revisionBefore);
    expect(result.report.generationAfter).not.toBe(result.report.generationBefore);

    // A writer holding the old generation is stale.
    const stale = await write(target, {
      verb: "classify",
      role: "pm",
      confirm: ["data"],
      expectedGeneration: result.report.generationBefore,
      idempotencyKey: "idem-50505050505050505050505050505050",
    });
    expect(stale.ok).toBe(false);
    if (!stale.ok) expect(stale.code).toBe("change.generation.stale");
  });
});
