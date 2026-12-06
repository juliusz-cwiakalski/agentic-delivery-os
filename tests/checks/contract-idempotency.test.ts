/**
 * TC-NFR-002 — twenty identical replay writes produce one revision, one event
 * and identical bytes (NFR-2, AC-F7-3).
 */
import { afterEach, describe, expect, test } from "bun:test";
import { collectContractIdentifiers } from "@delivery-os/core";
import {
  CHANGE_REF,
  CONTRACT_V1,
  createHarness,
  type Harness,
  storedContract,
  write,
} from "../fixtures/contract/write/harness";

let harness: Harness | undefined;
afterEach(() => {
  harness?.dispose();
  harness = undefined;
});

describe("TC-NFR-002 twenty identical replay writes produce one revision, one event and identical bytes", () => {
  test("twenty identical replay writes produce one revision, one event and identical bytes", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const request = {
      idempotencyKey: "idem-99999999999999999999999999999999",
      form: { item: { type: "example", statement: "the idempotent criterion" } },
    } as const;

    const applied = await write(target, request);
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    const file = `${target.folder}/chg-GH-901-contract.yaml`;
    const revision = applied.report.revisionAfter;
    const hash = target.hash(file);
    const events = target.events().filter((event) => event.kind === "contract.written").length;
    const commits = target.commits.length;
    const allocations = applied.report.allocations;

    const hashes: string[] = [];
    const revisions: number[] = [];
    for (let run = 0; run < 20; run += 1) {
      const replay = await write(target, request);
      expect(replay.ok).toBe(true);
      if (!replay.ok) return;
      expect(replay.report.replayed).toBe(true);
      expect(replay.report.allocations).toEqual(allocations);
      hashes.push(target.hash(file));
      revisions.push(replay.report.revisionAfter);
    }

    expect(new Set(revisions)).toEqual(new Set([revision]));
    expect(new Set(hashes)).toEqual(new Set([hash]));
    expect(target.events().filter((event) => event.kind === "contract.written")).toHaveLength(
      events,
    );
    expect(target.commits).toHaveLength(commits);

    // The control: a fresh key is a real write.
    const fresh = await write(target, {
      idempotencyKey: "idem-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaab",
      form: request.form,
    });
    expect(fresh.ok).toBe(true);
    if (fresh.ok) {
      expect(fresh.report.revisionAfter).toBe(revision + 1);
      expect(target.hash(file)).not.toBe(hash);
    }
    expect(target.events().filter((event) => event.kind === "contract.written")).toHaveLength(
      events + 1,
    );
  });

  test("no event repeats an identifier and every stored identifier stays in the history union (T-3)", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;

    for (const [key, statement] of [
      ["idem-11111111111111111111111111111112", "the first added criterion"],
      ["idem-11111111111111111111111111111113", "the second added criterion"],
    ] as const) {
      const applied = await write(target, {
        idempotencyKey: key,
        form: { item: { type: "example", statement } },
      });
      expect(applied.ok).toBe(true);
    }

    const events = target.events().filter((event) => event.kind === "contract.written");
    expect(events).toHaveLength(2);
    const union = new Set<string>();
    for (const event of events) {
      const allocations = Array.isArray(event.payload.allocations)
        ? event.payload.allocations.flatMap((entry) => {
            if (typeof entry !== "object" || entry === null) return [];
            const record = entry as { readonly id?: unknown };
            return typeof record.id === "string" ? [record.id] : [];
          })
        : [];
      const allocated = new Set(allocations);
      // T-3: the delta never repeats an identifier this event's allocations
      // carry, and never repeats one an earlier applied event already named.
      for (const id of allocations) {
        expect(union.has(id)).toBe(false);
        union.add(id);
      }
      const stored = Array.isArray(event.payload.storedIds)
        ? event.payload.storedIds.filter((entry): entry is string => typeof entry === "string")
        : [];
      for (const id of stored) {
        expect(allocated.has(id)).toBe(false);
        expect(union.has(id)).toBe(false);
        union.add(id);
      }
    }

    // The union is the history the allocator's high-water set reads: every
    // identifier the stored document carries is in it.
    for (const id of collectContractIdentifiers(storedContract(target))) {
      expect(union.has(id)).toBe(true);
    }
  });
});

/** One valid contract at revision 1 storing AC-01, PH-01 and `count` tests. */
const contractWithTests = (count: number): string =>
  [
    'schemaVersion: "change.contract.v1"',
    `changeRef: "${CHANGE_REF}"`,
    "revision: 1",
    'generatedBy: "contract set@0.1.0"',
    'title: "the probe change"',
    'kind: "feature"',
    "goal:",
    '  statement: "the probe change"',
    "  docs: none",
    "  scope:",
    '    in: ["the probe"]',
    "  nonGoals: []",
    "criteria:",
    '  - {id: "AC-01", type: "example", statement: "the first criterion"}',
    "facts: []",
    "decisions: {taken: [], openQuestions: []}",
    "proofs:",
    "  obligations: []",
    "  tests:",
    ...Array.from(
      { length: count },
      (_, index) =>
        `    - {id: "TC-${String(index + 1).padStart(3, "0")}", path: "tests/behaviour/probe.test.ts", case: "case ${String(index + 1)}"}`,
    ),
    "work:",
    "  phases:",
    '    - {id: "PH-01", title: "deliver the probe", goal: "the probe lands",',
    '       criteria: ["AC-01"], paths: ["packages/core/src/index.ts"],',
    "       dependsOn: [], verify: [], steps: [],",
    "       handover: {required: false, nextInputs: []}}",
    "flags: {active: [], removed: [], risks: []}",
    "",
  ].join("\n");

describe("TC-NFR-002 a write above the stored-identifier ceiling lands when nothing is new (T-3)", () => {
  test("a non-minting write on a contract above 430 stored identifiers lands with an empty delta", async () => {
    const target = createHarness();
    harness = target;
    // The stored contract carries 502 identifiers; the history records them in
    // two applied events, each under the 4 KiB payload cap, exactly as many
    // earlier writes would have.
    target.writeContractFile(contractWithTests(500));
    const testIds = (from: number, to: number): readonly string[] =>
      Array.from(
        { length: to - from },
        (_, index) => `TC-${String(from + index + 1).padStart(3, "0")}`,
      );
    const seeds: readonly (readonly string[])[] = [
      [...testIds(0, 250), "AC-01", "PH-01"],
      testIds(250, 500),
    ];
    for (const [index, storedIds] of seeds.entries()) {
      const appended = target.runtime.capsule.append({
        changeRef: CHANGE_REF,
        kind: "contract.written",
        eventKey: `seed-history-${String(index)}`,
        payload: {
          revision: 1,
          sections: ["proofs"],
          reason: "seed the identifier history",
          throughCommand: "set",
          storedIds,
        },
      });
      expect(appended.ok).toBe(true);
    }

    // A non-minting revise stores no identifier, so its delta is empty and the
    // payload does not grow with the 502 stored identifiers.
    const revised = await write(target, {
      verb: "revise",
      itemId: "AC-01",
      reason: "tighten the first criterion",
      idempotencyKey: "idem-11111111111111111111111111111114",
      form: { item: { type: "example", statement: "the first criterion, tightened" } },
    });
    expect(revised.ok).toBe(true);
    if (!revised.ok) return;
    expect(revised.report.revisionAfter).toBe(2);
    expect(storedContract(target).proofs.tests).toHaveLength(500);

    const applied = target
      .events()
      .filter((event) => event.kind === "contract.written")
      .at(-1);
    expect(applied?.payload.allocations).toBeUndefined();
    expect(applied?.payload.storedIds).toBeUndefined();
    expect(JSON.stringify(applied?.payload).length).toBeLessThan(1000);
  });
});
