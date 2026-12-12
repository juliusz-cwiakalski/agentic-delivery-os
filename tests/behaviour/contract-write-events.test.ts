/**
 * TC-WRITE-004 — a legacy file is refused and a contract write appends one
 * `contract.written` or refuses whole (AC-F7-4, AC-G1-8, EVT-CONTRACT-WRITTEN).
 */
import { afterEach, describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { payloadFieldViolations } from "@delivery-os/core";
import {
  CONTRACT_V1,
  createHarness,
  type Harness,
  write,
  yaml,
} from "../fixtures/contract/write/harness";

let harness: Harness | undefined;
afterEach(() => {
  harness?.dispose();
  harness = undefined;
});

describe("TC-WRITE-004 a legacy file is refused and a contract write appends one contract.written or refuses whole", () => {
  test("a legacy file is refused and a contract write appends one contract.written or refuses whole", async () => {
    // An earlier-shape folder: a specification and no contract.
    const legacy = createHarness();
    harness = legacy;
    writeFileSync(join(legacy.root, legacy.folder, "chg-GH-901-spec.md"), "# the specification\n");
    const legacyHash = legacy.treeHash();
    const refused = await write(legacy, { verb: "set", form: { document: CONTRACT_V1 } });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.code).toBe("change.file.legacy");
      expect(refused.writtenBytes).toBe(0);
    }
    expect(legacy.readContractFile()).toBeUndefined();
    expect(legacy.treeHash()).toBe(legacyHash);
    expect(legacy.commits).toHaveLength(0);
    legacy.dispose();
    harness = undefined;

    // A contract-only folder: one write, one event.
    const healthy = createHarness({ contract: CONTRACT_V1 });
    harness = healthy;
    const applied = await write(healthy, {
      idempotencyKey: "idem-cccccccccccccccccccccccccccccccc",
    });
    expect(applied.ok).toBe(true);
    const written = healthy.events().filter((event) => event.kind === "contract.written");
    expect(written).toHaveLength(1);
    // S-3, T-3: the declared payload carries `storedIds` when the revision adds
    // an identifier to the history, so the no-reuse history is the document's
    // and not only the allocator's. This pin follows the one declared key set.
    expect(Object.keys(written[0]?.payload ?? {}).sort()).toEqual([
      "allocations",
      "reason",
      "revision",
      "sections",
      "storedIds",
      "throughCommand",
    ]);
    // T-3: the member names the identifiers NEW to the history, never every
    // stored identifier, and never one this event's own allocations carry.
    expect(written[0]?.payload.storedIds).toEqual(["AC-01", "AC-02", "VFACT-01", "PH-01"]);
    expect(written[0]?.writer).toBe("contract");
    const hashAfter = healthy.hash(`${healthy.folder}/chg-GH-901-contract.yaml`);

    // The same write under a refusing capsule refuses whole: zero bytes, no
    // second event, the previous contract bytes restored.
    healthy.setCapsuleRefusal(true);
    const refusedByCapsule = await write(healthy, {
      idempotencyKey: "idem-dddddddddddddddddddddddddddddddd",
    });
    expect(refusedByCapsule.ok).toBe(false);
    healthy.setCapsuleRefusal(false);
    expect(healthy.hash(`${healthy.folder}/chg-GH-901-contract.yaml`)).toBe(hashAfter);
    expect(healthy.events().filter((event) => event.kind === "contract.written")).toHaveLength(1);
    expect(healthy.commits).toHaveLength(1);
  });
});

describe("TC-WRITE-004 a creation write records deliveryMetadata: declared in the closed payload (GH-496)", () => {
  test("a creation contract.written carries deliveryMetadata: declared", async () => {
    const target = createHarness();
    harness = target;
    const parsed = yaml.parse(CONTRACT_V1);
    if (!parsed.ok) throw new Error("the fixture does not parse");
    const created = await write(target, {
      verb: "set",
      idempotencyKey: "idem-ffffffffffffffffffffffffffffffff",
      form: { document: parsed.value },
    });
    expect(created.ok).toBe(true);
    const creation = target.events().find((event) => event.kind === "contract.written");
    expect(creation?.payload.deliveryMetadata).toBe("declared");
    expect(payloadFieldViolations("contract.written", creation?.payload ?? {})).toEqual([]);
  });
});

describe("TC-WRITE-004 an alias-carrying write records the alias mapping on the applied event (R-7)", () => {
  test("the applied contract.written carries the alias-to-identifier mapping", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const applied = await write(target, {
      idempotencyKey: "idem-eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee",
      form: { item: { alias: "sync", type: "example", statement: "the alias criterion" } },
    });
    expect(applied.ok).toBe(true);
    if (!applied.ok) return;
    expect(applied.report.aliases).toEqual({ sync: "AC-03" });
    const event = target.events().find((entry) => entry.kind === "contract.written");
    expect(event?.payload.aliases).toEqual({ sync: "AC-03" });
  });
});
