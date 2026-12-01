/**
 * GH-422 F-5/F-6, DEC-12, NFR-5, NG-10 — zero account, credential, prompt or
 * transcript content on the record, the surfaces and the evidence files
 * (TC-SEATB-VIEW-004).
 *
 * The scanner is one implementation over the five planted classes, so "zero
 * findings" on the delivered files is a measurement and not a blind pass: the
 * non-vacuity arm plants one value per class and requires all five to be
 * reported.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const CHANGE_FOLDER = "doc/changes/2026-12/2026-12-01--GH-422--seat-model-binding";

/** The five planted classes the disclosure rule forbids. */
export const FORBIDDEN_CLASSES = [
  "transcript",
  "cost",
  "token",
  "credential-shaped",
  "prompt-text",
] as const;

export type ForbiddenClass = (typeof FORBIDDEN_CLASSES)[number];

/** Canaries and shapes, one or more per class, shared by every arm of this suite. */
const CLASS_PATTERNS: Readonly<Record<ForbiddenClass, readonly RegExp[]>> = {
  transcript: [/PRIVACY-CANARY-transcript-body/i, /BEGIN (?:TRANSCRIPT|SESSION LOG)/i],
  cost: [
    /\b(?:cost|price|balance|quota)[a-z_-]*\b[^\n0-9]{0,16}\d/i,
    /\$\s?\d/,
    /\b(?:cost|price|balance|quota)[a-z_-]*\s*[:=]\s*\d/i,
  ],
  token: [/\btokens?(?:_[a-z]+)?\b[^\n0-9]{0,16}\d/i, /\btokens?_(?:input|output)\b/i],
  "credential-shaped": [
    /ghp_[A-Za-z0-9]{20,}/,
    /sk-[A-Za-z0-9]{20,}/,
    /AKIA[0-9A-Z]{16}/,
    /xox[bap]-[A-Za-z0-9-]{10,}/,
    /-----BEGIN (?:RSA|OPENSSH|EC|DSA) PRIVATE KEY-----/,
  ],
  "prompt-text": [/PRIVACY-CANARY-prompt-text/i, /\bPRIVACY-CANARY-prompt\b/i],
};

/** The account-figure shape: a figure word adjacent to a number, or a money amount. */
const ACCOUNT_FIGURE_SHAPES: readonly RegExp[] = [
  /\b(?:cost|tokens?|balance|quota|price)[a-z_-]*\b[^\n0-9]{0,12}\d/i,
  /\d[^\n]{0,6}%/,
  /\$\s?\d/,
];

/** Every forbidden class this text carries, in declaration order. */
export const classesIn = (text: string): readonly ForbiddenClass[] =>
  FORBIDDEN_CLASSES.filter((name) => CLASS_PATTERNS[name].some((pattern) => pattern.test(text)));

/** Whether the text carries an account-figure shape. */
export const hasAccountFigure = (text: string): boolean =>
  ACCOUNT_FIGURE_SHAPES.some((pattern) => pattern.test(text));

/** Whether the text carries an absolute user path (never allowed in evidence). */
export const hasAbsoluteUserPath = (text: string): boolean => /\/(?:home|Users)\//.test(text);

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

describe("TC-SEATB-VIEW-004 privacy scan: the evidence files", () => {
  const evidenceFiles = [`${CHANGE_FOLDER}/substitution-probe.md`];

  for (const file of evidenceFiles) {
    test(`${file} carries no forbidden class and no account figure`, () => {
      const text = read(file);
      expect(text.length).toBeGreaterThan(0);
      expect(classesIn(text)).toEqual([]);
      expect(hasAccountFigure(text)).toBe(false);
      expect(hasAbsoluteUserPath(text)).toBe(false);
    });
  }

  test("the probe's evidence file exists and records a verdict", () => {
    const text = read(`${CHANGE_FOLDER}/substitution-probe.md`);
    expect(text).toContain("Verdict");
    expect(text).toMatch(/PASS|FAIL/);
  });

  test("non-vacuity: the scanner reports all five planted classes", () => {
    const planted = [
      "PRIVACY-CANARY-transcript-body-3c9",
      "cost_usd=123.45",
      "tokens_input=987654",
      "sk-abcdefghijklmnopqrstuvwx",
      "PRIVACY-CANARY-prompt-text-7f1",
    ].join("\n");
    expect(classesIn(planted)).toEqual([...FORBIDDEN_CLASSES]);
    expect(hasAccountFigure(planted)).toBe(true);
  });

  test("non-vacuity: a clean sentence reports no class", () => {
    const clean = "The record names the seat, the binding model and the recorded model.";
    expect(classesIn(clean)).toEqual([]);
    expect(hasAccountFigure(clean)).toBe(false);
  });
});
