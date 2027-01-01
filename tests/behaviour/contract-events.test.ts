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
  CAPSULE_EVENT_KINDS,
  CAPSULE_PAYLOAD_FIELDS,
  CAPSULE_WRITERS,
  CHANGE_CLASSIFIED_PAYLOAD_FIELDS,
  CONTRACT_WRITTEN_PAYLOAD_FIELDS,
} from "@delivery-os/core/contracts";
import { createHarness as createLintHarness } from "../fixtures/contract/lint/harness";
import { createPreflightHarness } from "../fixtures/contract/preflight/harness";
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

    // N-9, R-7: an alias-carrying write records the alias mapping on the event.
    const aliasAdd = await write(target, {
      idempotencyKey: "idem-40404040404040404040404040404040",
      form: { item: { alias: "sync", type: "example", statement: "the alias write" } },
    });
    expect(aliasAdd.ok).toBe(true);
    const events = writtenEvents(target);
    expect(events).toHaveLength(4);

    // The declared payload key set is exact: the four required members, plus
    // `allocations` and `aliases` only when the write minted/tracked one (N-9),
    // and `storedIds` when the revision stores identifiers (S-3).
    for (const event of events) {
      const keys = Object.keys(event.payload).sort();
      const expected = [...CONTRACT_WRITTEN_PAYLOAD_FIELDS.required];
      // GH-496: only the creation write records the delivery-metadata marker.
      if ("deliveryMetadata" in event.payload) {
        expect(event.payload.deliveryMetadata).toBe("declared");
        expected.push("deliveryMetadata");
      }
      if ("allocations" in event.payload) {
        expect(Array.isArray(event.payload.allocations)).toBe(true);
        expected.push("allocations");
        expect((event.payload.allocations as readonly unknown[]).length).toBeGreaterThan(0);
      }
      if ("aliases" in event.payload) {
        expect(typeof event.payload.aliases).toBe("object");
        expected.push("aliases");
      }
      // S-3, T-3: a revision records only the identifiers NEW to the history,
      // so the no-reuse history is the document's and not only the allocator's
      // while the payload stays proportional to the write.
      if ("storedIds" in event.payload) {
        expect(Array.isArray(event.payload.storedIds)).toBe(true);
        expected.push("storedIds");
        expect((event.payload.storedIds as readonly unknown[]).length).toBeGreaterThan(0);
      }
      expect(keys).toEqual([...expected].sort());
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
    // F-31: every applied flag rides in its own member, not only the first, and
    // the reason states no tripwire claim this path never computed.
    expect(classified[0]?.payload.flags).toEqual(["contract"]);
    expect(String(classified[0]?.payload.reason)).not.toContain("tripwire");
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

describe("TC-EVT-003 lint change and preflight record gate.outcome under the verify writer with the delivered payload and no new kind", () => {
  test("lint change and preflight record gate.outcome under the verify writer with the delivered payload and no new kind", async () => {
    // 1. A passing lint appends one gate.outcome under the verify writer.
    const lintHarness = createLintHarness();
    try {
      const lintRun = await lintHarness.run(["change", "GH-901"]);
      expect(lintRun.exitCode).toBe(0);
      const lintGates = lintHarness
        .events()
        .filter((event) => event.kind === "gate.outcome" && event.writer === "verify");
      expect(lintGates).toHaveLength(1);
      expect(Object.keys(lintGates[0]?.payload ?? {}).sort()).toEqual([
        "gateSet",
        "gates",
        "headSha",
      ]);
      expect(payloadFieldViolations("gate.outcome", lintGates[0]?.payload ?? {})).toEqual([]);
    } finally {
      lintHarness.dispose();
    }

    // 2. A passing preflight records the same writer and payload for its subject.
    const preflightHarness = createPreflightHarness();
    try {
      const pass = await preflightHarness.run(["GH-902"]);
      expect(pass.exitCode).toBe(0);
      const gates = preflightHarness.events().filter((event) => event.kind === "gate.outcome");
      expect(gates).toHaveLength(1);
      expect(gates[0]?.writer).toBe("verify");
      expect(Object.keys(gates[0]?.payload ?? {}).sort()).toEqual(["gateSet", "gates", "headSha"]);
      expect(payloadFieldViolations("gate.outcome", gates[0]?.payload ?? {})).toEqual([]);

      // 3. The append is non-gating and a capsule refusal is disclosed beside the
      //    unchanged verdict.
      const refusing = createPreflightHarness({ refuseCapsule: true });
      try {
        const refused = await refusing.run(["GH-902"]);
        expect(refused.exitCode).toBe(0);
        expect(((refused.envelope?.data ?? {}) as Record<string, unknown>).verdict).toBe("pass");
      } finally {
        refusing.dispose();
      }
    } finally {
      preflightHarness.dispose();
    }

    // 4. A preflight miss returns the deterministic mechanical RFIND- and stores
    //    no finding.
    const missing = createPreflightHarness({ pathExists: () => false });
    try {
      const miss = await missing.run(["GH-902"]);
      expect(miss.exitCode).toBe(1);
      expect(String(((miss.envelope?.error ?? {}) as Record<string, unknown>).summary)).toMatch(
        /finding RFIND-[0-9]{2}$/u,
      );
      expect(missing.folderFiles().filter((name) => /finding/iu.test(name))).toEqual([]);
    } finally {
      missing.dispose();
    }

    // 5. The delivered gate.outcome still governs contract writes; GH-438 adds
    //    gate.run beside it under envelope v4.
    expect(CAPSULE_EVENT_KINDS).toContain("gate.outcome");
    expect(CAPSULE_EVENT_KINDS).toContain("gate.run");
    expect(CAPSULE_EVENT_KINDS).toContain("archive.created");
    expect(CAPSULE_EVENT_KINDS).toContain("delivery.paused");
    expect(CAPSULE_EVENT_KINDS).toContain("delivery.resumed");
    expect(CAPSULE_EVENT_KINDS).toHaveLength(19);
    expect(CAPSULE_WRITERS).toContain("archive");
    expect(CAPSULE_WRITERS).toContain("dispatch");

    // 6. The preflight's own artifact write stays empty on a pass.
    const clean = createPreflightHarness();
    try {
      const before = clean.contractBytes();
      await clean.run(["GH-902"]);
      expect(clean.contractBytes()).toBe(before);
      expect(clean.folderFiles()).toEqual(["chg-GH-902-contract.yaml", "events.jsonl"]);
    } finally {
      clean.dispose();
    }
  });
});
