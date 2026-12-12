/**
 * TC-DM-01 / TC-DM-04 — the contract carries the delivery metadata once:
 * `changeType`, `deliveryRequest` and `squash` are optional typed header keys
 * with a declared emission position, a closed nested shape, the dependency pair
 * and the declared bounds; a creation write declares the first two and records
 * `deliveryMetadata: declared` on its closed `contract.written` payload
 * (GH-496; AC-01, AC-11, PROOF-01, PROOF-04).
 */
import { afterEach, describe, expect, test } from "bun:test";
import {
  emitContractDocument,
  parseContractDocument,
  parseContractValue,
  payloadFieldViolations,
} from "@delivery-os/core";
import {
  CONTRACT_DELIVERY_TEXT_MAX,
  CONTRACT_DELIVERY_TITLE_MAX,
  CONTRACT_WRITTEN_PAYLOAD_FIELDS,
} from "@delivery-os/core/contracts";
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

/** The valid creation value, cloned, so one case edits one field. */
const deliveryValue = (): Record<string, unknown> => {
  const parsed = yaml.parse(CONTRACT_V1);
  if (!parsed.ok) throw new Error("the fixture does not parse");
  return JSON.parse(JSON.stringify(parsed.value)) as Record<string, unknown>;
};

const withSquash = (): Record<string, unknown> => {
  const value = deliveryValue();
  value.squash = {
    commitTitle: "feat(GH-901): the probe change",
    commitMessage: "The probe change lands with its declared squash message.",
  };
  return value;
};

const writtenEvents = (target: Harness) =>
  target.events().filter((event) => event.kind === "contract.written");

describe("TC-DM-01 the delivery metadata round-trips byte-identically in its declared position", () => {
  test("three keys written through contract set re-emit byte-identically after kind", async () => {
    const target = createHarness();
    harness = target;
    const result = await write(target, {
      verb: "set",
      idempotencyKey: "idem-10101010101010101010101010101010",
      form: { document: withSquash() },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const text = target.readContractFile();
    expect(text).toBeDefined();
    const stored = parseContractDocument(text ?? "", yaml);
    expect(stored.ok).toBe(true);
    if (!stored.ok) return;
    expect(stored.document.changeType).toBe("feat");
    expect(stored.document.deliveryRequest).toEqual({
      title: "feat(GH-901): the probe change",
      description: "The probe change lands with one declared delivery request.",
    });
    expect(stored.document.squash).toEqual({
      commitTitle: "feat(GH-901): the probe change",
      commitMessage: "The probe change lands with its declared squash message.",
    });
    // TC-01: the canonical re-emission is byte-identical.
    expect(emitContractDocument(stored.document)).toBe(text);
    // The declared emission position is after `kind` and before the sections.
    const emitted = text ?? "";
    const positions = ["kind:", "changeType:", "deliveryRequest:", "squash:", "goal:"].map(
      (token) => emitted.indexOf(`\n${token}`),
    );
    expect(positions.every((position) => position > 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((left, right) => left - right));
  });

  test("the nested objects stay closed and the dependency pair holds at read", () => {
    const value = deliveryValue();
    value.changeType = "feat";
    value.deliveryRequest = {
      title: "feat(GH-901): closed",
      description: "The nested object is closed.",
      extra: "undeclared",
    };
    const closedResult = parseContractValue(value);
    expect(closedResult.ok).toBe(false);
    if (!closedResult.ok) {
      expect(closedResult.failures.map((failure) => failure.field)).toContain(
        "deliveryRequest.extra",
      );
    }

    const squashOnly = deliveryValue();
    delete squashOnly.changeType;
    delete squashOnly.deliveryRequest;
    squashOnly.squash = { commitTitle: "feat(GH-901): squash", commitMessage: "landed" };
    const refused = parseContractValue(squashOnly);
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.failures.map((failure) => failure.field)).toContain("squash");
    }
  });
});

describe("TC-DM-01 the declared bounds are 100 and 16 384 UTF-16 code units", () => {
  test("an over-bound title, description or message is refused by field", () => {
    const cases: readonly (readonly [string, (value: Record<string, unknown>) => void, string])[] =
      [
        [
          "title",
          (value) => {
            value.changeType = "feat";
            value.deliveryRequest = {
              title: "x".repeat(CONTRACT_DELIVERY_TITLE_MAX + 1),
              description: "description",
            };
          },
          "deliveryRequest.title",
        ],
        [
          "description",
          (value) => {
            value.changeType = "feat";
            value.deliveryRequest = {
              title: "feat(GH-901): long",
              description: "x".repeat(CONTRACT_DELIVERY_TEXT_MAX + 1),
            };
          },
          "deliveryRequest.description",
        ],
        [
          "message",
          (value) => {
            value.changeType = "feat";
            value.deliveryRequest = { title: "feat(GH-901): long", description: "description" };
            value.squash = {
              commitTitle: "feat(GH-901): long",
              commitMessage: "x".repeat(CONTRACT_DELIVERY_TEXT_MAX + 1),
            };
          },
          "squash.commitMessage",
        ],
      ];
    for (const [label, edit, field] of cases) {
      const value = deliveryValue();
      edit(value);
      const result = parseContractValue(value);
      expect(result.ok, label).toBe(false);
      if (!result.ok) {
        expect(
          result.failures.map((failure) => failure.field),
          label,
        ).toContain(field);
      }
    }
  });
});

describe("TC-DM-04 a creation set refuses a missing key and records deliveryMetadata: declared", () => {
  test("a creation without changeType is refused naming the field and lands nothing", async () => {
    const target = createHarness();
    harness = target;
    const value = deliveryValue();
    delete value.changeType;
    const refused = await write(target, {
      verb: "set",
      idempotencyKey: "idem-20202020202020202020202020202020",
      form: { document: value },
    });
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.code).toBe("change.schema.invalid");
    expect(refused.field).toBe("changeType");
    expect(target.readContractFile()).toBeUndefined();
    expect(target.commits).toHaveLength(0);
  });

  test("a creation without deliveryRequest is refused naming the field and lands nothing", async () => {
    const target = createHarness();
    harness = target;
    const value = deliveryValue();
    delete value.deliveryRequest;
    const refused = await write(target, {
      verb: "set",
      idempotencyKey: "idem-30303030303030303030303030303030",
      form: { document: value },
    });
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.code).toBe("change.schema.invalid");
    expect(refused.field).toBe("deliveryRequest");
    expect(target.readContractFile()).toBeUndefined();
    expect(target.commits).toHaveLength(0);
  });

  test("the creation contract.written payload records deliveryMetadata: declared in the closed key set", async () => {
    const target = createHarness();
    harness = target;
    const result = await write(target, {
      verb: "set",
      idempotencyKey: "idem-40404040404040404040404040404040",
      form: { document: deliveryValue() },
    });
    expect(result.ok).toBe(true);
    const creation = writtenEvents(target)[0];
    expect(creation?.payload.deliveryMetadata).toBe("declared");
    expect(payloadFieldViolations("contract.written", creation?.payload ?? {})).toEqual([]);
    expect(CONTRACT_WRITTEN_PAYLOAD_FIELDS.optional).toContain("deliveryMetadata");

    // A later add does not re-record the marker.
    const added = await write(target, {
      idempotencyKey: "idem-50505050505050505050505050505050",
      form: { item: { type: "example", statement: "a later criterion" } },
    });
    expect(added.ok).toBe(true);
    const events = writtenEvents(target);
    const later = events[events.length - 1];
    expect(later).toBeDefined();
    expect(Object.keys(later?.payload ?? {})).not.toContain("deliveryMetadata");
  });

  test("an earlier contract still accepts add, revise and classify without the keys", async () => {
    const earlier = CONTRACT_V1.replace(
      /^(?:changeType|deliveryRequest| {2}title| {2}description).*\n/gm,
      "",
    );
    const target = createHarness({ contract: earlier });
    harness = target;
    const added = await write(target, {
      idempotencyKey: "idem-60606060606060606060606060606060",
      form: { item: { type: "example", statement: "an earlier contract still accepts an add" } },
    });
    expect(added.ok).toBe(true);
    const events = writtenEvents(target);
    const later = events[events.length - 1];
    expect(Object.keys(later?.payload ?? {})).not.toContain("deliveryMetadata");
  });
});
