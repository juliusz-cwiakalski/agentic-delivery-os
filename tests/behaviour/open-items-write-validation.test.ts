/**
 * TC-STATE-024 — one planted defect per validation family over the injected
 * `change-register-grammar` value, each beside its paired clean control.
 *
 * Families: the schema, the byte cap, the canonical emission, the identifier
 * grammar (of the injected value, never a second parse), reference resolution,
 * the command policy and the secret scan. The module's purity is asserted from
 * its own source: no filesystem, path, YAML or `scripts/**` import.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import {
  type ChangeIssue,
  type ChangeOpenItemsContext,
  type ChangeOpenItemsDocument,
  type ChangeRegisterGrammarValue,
  canonicalOpenItemsBytes,
  identifierViolations,
  openItemsByteLength,
  parseOpenItemsValue,
  secretScanViolations,
  validateOpenItemsDocument,
} from "../../packages/core/src/domain/change-open-items";

const ROOT = process.cwd();
const FIXTURE = "tests/fixtures/open-items/healthy.yaml";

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
  ],
};

const CONTEXT: ChangeOpenItemsContext = {
  grammar: GRAMMAR,
  phaseIdentifiers: ["PH-05", "PH-03-S01"],
  decisionIdentifiers: ["DEC-02"],
  citedCommands: [],
};

const healthy = (): ChangeOpenItemsDocument => {
  const parsed = parseOpenItemsValue(parse(readFileSync(join(ROOT, FIXTURE), "utf8")) as unknown);
  if (!parsed.ok) throw new Error("the healthy fixture must parse");
  return parsed.document;
};

const fields = (issues: readonly ChangeIssue[]): string[] => issues.map((entry) => entry.field);

describe("TC-STATE-024 the clean control", () => {
  test("the healthy document validates with zero issues over the injected value", () => {
    expect(validateOpenItemsDocument(healthy(), CONTEXT)).toEqual([]);
  });

  test("two emissions differ in no byte", () => {
    const document = healthy();
    expect(canonicalOpenItemsBytes(document)).toBe(canonicalOpenItemsBytes(document));
  });
});

describe("TC-STATE-024 the byte cap", () => {
  test("an over-cap document is refused and a small one is the paired control", () => {
    const document = healthy();
    expect(openItemsByteLength(document)).toBeLessThan(128 * 1024);
    const huge: ChangeOpenItemsDocument = {
      ...document,
      blockers: document.blockers.map((item) => ({ ...item, text: "x".repeat(200_000) })),
    };
    const issues = validateOpenItemsDocument(huge, CONTEXT);
    expect(fields(issues)).toContain("document");
    expect(validateOpenItemsDocument(document, CONTEXT)).toEqual([]);
  });
});

describe("TC-STATE-024 the identifier grammar of the injected value", () => {
  test("a body width outside the accepted set is refused and the declared width passes", () => {
    expect(identifierViolations("PH-05", GRAMMAR, "due")).toEqual([]);
    const bad = identifierViolations("PH-999", GRAMMAR, "due");
    expect(fields(bad)).toEqual(["due"]);
    expect(bad[0]?.detail).toContain("width");
  });

  test("the scoped form is admitted and an unregistered prefix is refused", () => {
    expect(identifierViolations("PH-03-S01", GRAMMAR, "due")).toEqual([]);
    const unregistered = identifierViolations("ZZ-01", GRAMMAR, "due");
    expect(unregistered[0]?.detail).toContain("not registered");
    const lowercase = identifierViolations("ph-01", GRAMMAR, "due");
    expect(fields(lowercase)).toEqual(["due"]);
  });

  test("a swapped grammar value changes the refusal", () => {
    expect(identifierViolations("PH-03-S01", GRAMMAR, "due")).toEqual([]);
    const narrowed: ChangeRegisterGrammarValue = { ...GRAMMAR, segmentWordMaxLength: 2 };
    const refused = identifierViolations("PH-03-S01", narrowed, "due");
    expect(fields(refused)).toEqual(["due"]);
    expect(refused[0]?.detail).toContain("maximum");
  });

  test("an off-grammar reference is refused through the document validation", () => {
    const document = healthy();
    const bad: ChangeOpenItemsDocument = {
      ...document,
      blockers: document.blockers.map((item) => ({ ...item, due: "PH-999" })),
    };
    expect(fields(validateOpenItemsDocument(bad, CONTEXT))).toContain("blockers[0].due");
    expect(validateOpenItemsDocument(document, CONTEXT)).toEqual([]);
  });
});

describe("TC-STATE-024 reference resolution and the command policy", () => {
  test("an unresolved DEC citation is refused and the declared one passes", () => {
    const document = healthy();
    const unresolved = validateOpenItemsDocument(document, {
      ...CONTEXT,
      decisionIdentifiers: ["DEC-09"],
    });
    expect(fields(unresolved)).toContain("decisions[0].cites[1]");
    expect(validateOpenItemsDocument(document, CONTEXT)).toEqual([]);
  });

  test("an unresolved phase due is refused and the declared phase passes", () => {
    const document = healthy();
    const unresolved = validateOpenItemsDocument(document, {
      ...CONTEXT,
      phaseIdentifiers: ["PH-01"],
    });
    expect(fields(unresolved)).toContain("blockers[0].due");
    expect(validateOpenItemsDocument(document, CONTEXT)).toEqual([]);
  });

  test("a cited command outside the policy is refused and the declared one passes", () => {
    const document = healthy();
    const cited: ChangeOpenItemsDocument = {
      ...document,
      decisions: document.decisions.map((item) => ({
        ...item,
        cites: [...(item.cites ?? []), "spend change"],
      })),
    };
    expect(fields(validateOpenItemsDocument(cited, CONTEXT))).toContain("decisions[0].cites[3]");
    expect(
      validateOpenItemsDocument(cited, { ...CONTEXT, citedCommands: ["spend change"] }),
    ).toEqual([]);
  });
});

describe("TC-STATE-024 the secret scan", () => {
  test("a secret-shaped value is refused, names the field, and never echoes the value", () => {
    const document = healthy();
    const token = `ghp_${"a".repeat(30)}`;
    const leaked: ChangeOpenItemsDocument = {
      ...document,
      blockers: document.blockers.map((item) => ({ ...item, text: `token ${token}` })),
    };
    const issues = secretScanViolations(leaked);
    expect(fields(issues)).toEqual(["blockers[0].text"]);
    expect(issues[0]?.detail).not.toContain(token);
    expect(secretScanViolations(document)).toEqual([]);
  });
});

describe("TC-STATE-024 the module is pure and the register is not parsed here", () => {
  test("no filesystem, path, YAML or scripts import; no clock, randomness or process", () => {
    const text = readFileSync(join(ROOT, "packages/core/src/domain/change-open-items.ts"), "utf8");
    expect(text.includes("node:")).toBe(false);
    expect(text.includes('from "yaml"')).toBe(false);
    expect(text.includes("scripts/")).toBe(false);
    expect(text.includes("Date.now")).toBe(false);
    expect(text.includes("Math.random")).toBe(false);
    expect(text.includes("process.")).toBe(false);
    expect(text.includes("register-loader")).toBe(false);
  });

  test("the repair module is pure as well", () => {
    const text = readFileSync(join(ROOT, "packages/core/src/domain/change-repair.ts"), "utf8");
    expect(text.includes("node:")).toBe(false);
    expect(text.includes('from "yaml"')).toBe(false);
    expect(text.includes("readFileSync")).toBe(false);
  });
});

describe("TC-STATE-003 a malformed write through the transaction", () => {
  test("a schema failure refuses with the typed code, zero bytes and no event", async () => {
    const { runChangeWrite } = await import(
      "../../packages/core/src/domain/change-write-transaction"
    );
    const { makeTxnHarness, seededDocument, TXN_REF } = await import(
      "../fixtures/change-txn/harness"
    );
    const harness = makeTxnHarness();
    harness.seed(seededDocument());
    const before = harness.bytes();
    const outcome = await runChangeWrite(harness.runtime, {
      changeRef: TXN_REF,
      role: "pm",
      idempotencyKey: "idem-0123456789abcdef0123456789abcdef",
      generatedBy: "blockers add@0.1.0",
      mutate: (current) => ({
        ...current,
        blockers: [...current.blockers, { ...current.blockers[0]!, owner: "" }],
      }),
      message: { subject: "feat(GH-434): add" },
      stateEvent: {
        kind: "change.classified",
        eventKey: "classify-1",
        payload: { flag: "owner-only", reason: "signed" },
      },
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.code).toBe("change.schema.invalid");
    expect(harness.bytes()).toBe(before);
    expect(harness.events).toHaveLength(0);
    expect(harness.commits).toHaveLength(0);
  });
});
