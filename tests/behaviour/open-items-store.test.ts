/**
 * TC-STATE-002 — the open-items document shape, the closed-item and
 * next-actions refusals, the `ref` rule and the question/owner-gate inversion.
 * Also carries the phase-2 repair decision (canonical, formatting-only,
 * value-changing, unparseable) beside its parsed-value controls.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import {
  addOpenItem,
  canonicalOpenItemsBytes,
  type ChangeIssue,
  type ChangeOpenItemsDocument,
  type ChangeRegisterGrammarValue,
  deriveChangeIdempotencyKey,
  emptyOpenItemsDocument,
  hasOpenItems,
  highestRef,
  nextRevision,
  parseOpenItemsValue,
  type RankedOpenItem,
  rankedOpenItems,
  removeOpenItem,
  withReceipt,
} from "../../packages/core/src/domain/change-open-items";
import { decideChangeRepair } from "../../packages/core/src/domain/change-repair";

const ROOT = process.cwd();
const FIXTURE = "tests/fixtures/open-items/healthy.yaml";
const HAND_EDITED = "tests/fixtures/open-items/hand-edited.yaml";

const GRAMMAR: ChangeRegisterGrammarValue = {
  schemaVersion: "id-prefix-register.v1",
  separator: "-",
  prefixPattern: "^[A-Z][A-Z0-9_]*$",
  segmentPattern: "^[A-Z][A-Z0-9_]*$",
  numericPattern: "^[0-9]+$",
  casePolicy: "uppercase",
  prefixMinLength: 2,
  prefixMaxLength: 5,
  segmentWordMinLength: 2,
  segmentWordMaxLength: 14,
  rows: [
    { prefix: "PH", bodyStyle: "numeric", widths: [1, 2], scoped: true },
    { prefix: "DEC", bodyStyle: "numeric", widths: [1, 2], scoped: false },
    { prefix: "OQ", bodyStyle: "numeric", widths: [1, 2], scoped: false },
    { prefix: "AC", bodyStyle: "numeric", widths: [1, 2], scoped: false },
    { prefix: "VFACT", bodyStyle: "numeric", widths: [1, 2], scoped: false },
    { prefix: "TC", bodyStyle: "numeric", widths: [2, 3], scoped: true },
    { prefix: "MET", bodyStyle: "slug", widths: [], scoped: false },
  ],
};

const raw = (path: string): string => readFileSync(join(ROOT, path), "utf8");

const healthyValue = (): Record<string, unknown> => parse(raw(FIXTURE)) as Record<string, unknown>;

const healthyDocument = (): ChangeOpenItemsDocument => {
  const parsed = parseOpenItemsValue(healthyValue());
  if (!parsed.ok) throw new Error("the healthy fixture must parse");
  return parsed.document;
};

const issueFields = (issues: readonly ChangeIssue[]): string[] =>
  issues.map((entry) => entry.field);

describe("TC-STATE-002 the open-items document shape", () => {
  test("the canonical fixture parses and re-emits byte for byte", () => {
    const text = raw(FIXTURE);
    const parsed = parseOpenItemsValue(parse(text));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(canonicalOpenItemsBytes(parsed.document)).toBe(text);
    expect(canonicalOpenItemsBytes(parsed.document)).toBe(canonicalOpenItemsBytes(parsed.document));
  });

  test("a formatting-only hand edit parses to the same values and a different byte string", () => {
    const editedText = raw(HAND_EDITED);
    const edited = parseOpenItemsValue(parse(editedText));
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    expect(canonicalOpenItemsBytes(edited.document)).toBe(raw(FIXTURE));
    expect(editedText).not.toBe(canonicalOpenItemsBytes(edited.document));
  });

  test("the document holds only blockers, questions and decisions", () => {
    for (const list of ["blockers", "questions", "decisions"] as const) {
      const value = healthyValue();
      delete value[list];
      const parsed = parseOpenItemsValue(value);
      expect(parsed.ok).toBe(false);
      if (!parsed.ok) expect(issueFields(parsed.issues)).toContain(list);
    }
  });

  test("no next-actions list and no tasks key exists in any direction", () => {
    for (const key of ["next_actions", "tasks", "nextActions"]) {
      const parsed = parseOpenItemsValue({ ...healthyValue(), [key]: [] });
      expect(parsed.ok, key).toBe(false);
      if (!parsed.ok) expect(issueFields(parsed.issues)).toContain(`document.${key}`);
    }
  });

  test("a closed record is not representable: a closed key is an undeclared key", () => {
    for (const key of ["closedAt", "status", "closed"]) {
      const value = healthyValue();
      const blocker = (value.blockers as Record<string, unknown>[])[0] as Record<string, unknown>;
      const parsed = parseOpenItemsValue({ ...value, blockers: [{ ...blocker, [key]: "x" }] });
      expect(parsed.ok, key).toBe(false);
      if (!parsed.ok) expect(issueFields(parsed.issues)).toContain(`blockers[0].${key}`);
    }
  });

  test("a missing required key is refused and the clean control passes", () => {
    const value = healthyValue();
    const blocker = { ...(value.blockers as Record<string, unknown>[])[0] } as Record<
      string,
      unknown
    >;
    delete blocker.owner;
    const parsed = parseOpenItemsValue({ ...value, blockers: [blocker] });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(issueFields(parsed.issues)).toContain("blockers[0].owner");
    expect(parseOpenItemsValue(healthyValue()).ok).toBe(true);
  });

  test("ref is a within-file positive number, never a catalog identifier", () => {
    const value = healthyValue();
    const blocker = (value.blockers as Record<string, unknown>[])[0] as Record<string, unknown>;
    for (const ref of ["BLK-1", "GH-434", 0, -1, 1.5, null]) {
      const parsed = parseOpenItemsValue({ ...value, blockers: [{ ...blocker, ref }] });
      expect(parsed.ok, String(ref)).toBe(false);
      if (!parsed.ok) expect(issueFields(parsed.issues)).toContain("blockers[0].ref");
    }
    expect(parseOpenItemsValue({ ...value, blockers: [{ ...blocker, ref: 7 }] }).ok).toBe(true);
  });

  test("the default and expiry rule is exactly inverted between a question and an owner gate", () => {
    const value = healthyValue();
    const question = (value.questions as Record<string, unknown>[])[0] as Record<string, unknown>;
    const base = { ...question };
    delete base.default;
    delete base.expires;
    delete base.answer;
    delete base.answeredAt;

    // An owner gate: no default, no expiry.
    expect(parseOpenItemsValue({ ...value, questions: [base] }).ok).toBe(true);
    // A question: a default with its expiry.
    expect(
      parseOpenItemsValue({
        ...value,
        questions: [{ ...base, default: "yes", expires: "2026-12-08" }],
      }).ok,
    ).toBe(true);
    // A default without an expiry is refused.
    const noExpiry = parseOpenItemsValue({
      ...value,
      questions: [{ ...base, default: "yes" }],
    });
    expect(noExpiry.ok).toBe(false);
    if (!noExpiry.ok) expect(issueFields(noExpiry.issues)).toContain("questions[0].expires");
    // An expiry without a default is refused: an owner gate cannot expire.
    const gateExpiry = parseOpenItemsValue({
      ...value,
      questions: [{ ...base, expires: "2026-12-08" }],
    });
    expect(gateExpiry.ok).toBe(false);
    if (!gateExpiry.ok) expect(issueFields(gateExpiry.issues)).toContain("questions[0].expires");
  });

  test("the ranked order is blockers, questions, decisions, oldest first then ref", () => {
    const document = healthyDocument();
    const ranked = rankedOpenItems(document);
    expect(ranked.map((entry) => entry.list)).toEqual(["blockers", "questions", "decisions"]);
    const twoBlockers: ChangeOpenItemsDocument = {
      ...document,
      blockers: [
        { ref: 2, text: "later", owner: "pm", due: "PH-05", raisedAt: "2026-12-02T00:00:00Z" },
        { ref: 1, text: "first", owner: "pm", due: "PH-05", raisedAt: "2026-12-01T00:00:00Z" },
      ],
    };
    const order = rankedOpenItems(twoBlockers)
      .slice(0, 2)
      .map((entry) => (entry as Extract<RankedOpenItem, { list: "blockers" }>).item.ref);
    expect(order).toEqual([1, 2]);
  });

  test("the revision increments on a content write and never on a failed parse", () => {
    const document = healthyDocument();
    expect(document.revision).toBe(2);
    expect(nextRevision(document)).toBe(3);
    const added = addOpenItem(document, "blockers", {
      ref: 4,
      text: "one more",
      owner: "pm",
      due: "PH-05",
      raisedAt: "2026-12-01T10:00:00Z",
    });
    expect(added.revision).toBe(3);
    expect(added.blockers).toHaveLength(2);
    expect(highestRef(added)).toBe(4);
    const removed = removeOpenItem(added, "blockers", 4);
    expect(removed.revision).toBe(4);
    expect(removed.blockers).toHaveLength(1);
    const failed = parseOpenItemsValue({ ...healthyValue(), revision: "2" });
    expect(failed.ok).toBe(false);
  });

  test("the receipt carries the idempotency key and its bounded outcome", () => {
    const document = healthyDocument();
    const key = deriveChangeIdempotencyKey(["blockers", "add", "GH-434", "1", "text"]);
    expect(key).toMatch(/^idem-[a-f0-9]{32}$/);
    expect(deriveChangeIdempotencyKey(["blockers", "add", "GH-434", "1", "text"])).toBe(key);
    expect(deriveChangeIdempotencyKey(["blockers", "add", "GH-434", "1", "other"])).not.toBe(key);
    const receipted = withReceipt(document, { key, outcome: "applied" });
    expect(receipted.receipt).toEqual({ key, outcome: "applied" });
    const parsed = parseOpenItemsValue(parse(canonicalOpenItemsBytes(receipted)));
    expect(parsed.ok).toBe(true);
  });

  test("the empty document is verified-empty and a first write starts from revision 0", () => {
    const empty = emptyOpenItemsDocument("GH-434", "blockers add@0.1.0");
    expect(empty.revision).toBe(0);
    expect(hasOpenItems(empty)).toBe(false);
    expect(canonicalOpenItemsBytes(empty)).toContain("blockers: []");
  });
});

describe("TC-STATE-002 repair decision", () => {
  const healthy = (): ChangeOpenItemsDocument => healthyDocument();

  test("a canonical file needs no repair", () => {
    const document = healthy();
    const bytes = canonicalOpenItemsBytes(document);
    const decision = decideChangeRepair({
      working: { ok: true, document },
      committed: { ok: true, document },
      workingBytes: bytes,
      committedBytes: bytes,
    });
    expect(decision.outcome).toBe("canonical");
    if (decision.outcome === "canonical") expect(decision.code).toBe("change.repair.not-needed");
  });

  test("a formatting-only edit repairs to canonical bytes and preserves every value", () => {
    const document = healthy();
    const canonical = canonicalOpenItemsBytes(document);
    const edited = parseOpenItemsValue(parse(raw(HAND_EDITED)));
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    const decision = decideChangeRepair({
      working: edited,
      committed: { ok: true, document },
      workingBytes: raw(HAND_EDITED),
      committedBytes: canonical,
    });
    expect(decision.outcome).toBe("formatting-only");
    if (decision.outcome !== "formatting-only") return;
    expect(decision.bytes).toBe(canonical);
    expect(decision.valuesPreserved).toBe(true);
  });

  test("a value-changing edit is unsafe and the paired formatting edit is not", () => {
    const committed = healthy();
    const changed: ChangeOpenItemsDocument = {
      ...committed,
      blockers: committed.blockers.map((item) => ({ ...item, owner: "someone-else" })),
    };
    const unsafe = decideChangeRepair({
      working: { ok: true, document: changed },
      committed: { ok: true, document: committed },
      workingBytes: canonicalOpenItemsBytes(changed),
      committedBytes: canonicalOpenItemsBytes(committed),
    });
    expect(unsafe.outcome).toBe("value-change");
    if (unsafe.outcome === "value-change") expect(unsafe.code).toBe("change.repair.unsafe");

    const formatting = decideChangeRepair({
      working: { ok: true, document: committed },
      committed: { ok: true, document: committed },
      workingBytes: raw(HAND_EDITED),
      committedBytes: canonicalOpenItemsBytes(committed),
    });
    expect(formatting.outcome).toBe("formatting-only");
  });

  test("an unparseable working file is unsafe and never repaired", () => {
    const committed = healthy();
    const decision = decideChangeRepair({
      working: {
        ok: false,
        issues: [{ code: "change.schema.invalid", field: "questions[0].expires", detail: "x" }],
      },
      committed: { ok: true, document: committed },
      workingBytes: "questions: [",
      committedBytes: canonicalOpenItemsBytes(committed),
    });
    expect(decision.outcome).toBe("unparseable");
    if (decision.outcome === "unparseable") expect(decision.code).toBe("change.repair.unsafe");
  });
});
