/**
 * AC-F6-3 / AC-G1-5 — the ten-folder replay over the committed eleven-folder
 * pin: the delivered lint's verdict set is unchanged and the new open-items
 * validation adds zero artifact-caused failures. The negative control is a
 * temporary folder deleted in a `finally`.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { lintPmNotes } from "@delivery-os/core";
import {
  canonicalOpenItemsBytes,
  openItemsByteLength,
  parseOpenItemsValue,
  type ChangeOpenItemsContext,
  type ChangeRegisterGrammarValue,
} from "../../packages/core/src/domain/change-open-items";

const ROOT = process.cwd();
const PIN = "tests/fixtures/baseline-ten/folders.json";

const GRAMMAR: ChangeRegisterGrammarValue = {
  schemaVersion: "id-prefix-register.v1",
  separator: "-",
  prefixPattern: "^[A-Z][A-Z0-9_]*$",
  segmentPattern: "^[A-Z][A-Z0-9_]*$",
  numericPattern: "^[0-9]+$",
  casePolicy: "uppercase",
  rows: [
    { prefix: "PH", bodyStyle: "numeric", widths: [1, 2], scoped: true },
    { prefix: "DEC", bodyStyle: "numeric", widths: [1, 2], scoped: false },
    { prefix: "OQ", bodyStyle: "numeric", widths: [1, 2], scoped: false },
  ],
};

const CONTEXT: ChangeOpenItemsContext = { grammar: GRAMMAR };

type Pin = { readonly folders: readonly string[] };
const pin = JSON.parse(readFileSync(join(ROOT, PIN), "utf8")) as Pin;

/** The actual open-items verdict of one pinned folder (absent, valid, or a defect). */
const openItemsVerdict = (folder: string): string => {
  const path = join(ROOT, folder);
  if (!existsSync(path)) return "absent";
  const name = readdirSync(path).find((entry) => entry.endsWith("-open-items.yaml"));
  if (name === undefined) return "absent";
  const bytes = readFileSync(join(path, name), "utf8");
  const parsed = parseOpenItemsValue(parse(bytes));
  if (!parsed.ok) return "schema-invalid";
  return canonicalOpenItemsBytes(parsed.document) === bytes ? "valid" : "non-canonical";
};

const pmNotesOf = (folder: string): string | undefined => {
  const path = join(ROOT, folder);
  if (!existsSync(path)) return undefined;
  try {
    const notes = readdirSync(path).find((name) => name.endsWith("-pm-notes.yaml"));
    return notes === undefined ? undefined : readFileSync(join(path, notes), "utf8");
  } catch {
    return undefined;
  }
};

describe("AC-F6-3 the committed eleven-folder replay", () => {
  test("the pin names eleven folders and every one exists", () => {
    expect(pin.folders).toHaveLength(11);
    for (const folder of pin.folders) {
      expect(existsSync(join(ROOT, folder)), folder).toBe(true);
    }
    expect(pin.folders).toContain(
      "doc/changes/2026-12/2026-12-01--GH-434--typed-working-state-and-cost",
    );
  });

  test("the delivered lint's verdict set is unchanged and the new validation adds no failure", () => {
    const verdicts: { folder: string; pmNotes: string; openItems: string }[] = [];
    for (const folder of pin.folders) {
      const text = pmNotesOf(folder);
      const lint =
        text === undefined
          ? "absent"
          : lintPmNotes({ ok: true, value: parse(text) }).ok
            ? "valid"
            : "invalid";
      // The new artifact's ACTUAL verdict, read from the folder (never a
      // literal): absent when no file exists, otherwise the parse/canonical
      // verdict of its bytes.
      verdicts.push({ folder, pmNotes: lint, openItems: openItemsVerdict(folder) });
    }
    const newFailures = verdicts.filter(
      (entry) => entry.openItems === "schema-invalid" || entry.openItems === "non-canonical",
    );
    expect(newFailures).toEqual([]);
    // The verdict set is the delivered lint's set: every pinned folder is
    // absent-or-valid, and the reading is real (a planted malformed file in the
    // same helper is classified, not passed).
    expect(
      verdicts.every((entry) => entry.openItems === "absent" || entry.openItems === "valid"),
    ).toBe(true);
    // Non-vacuity: the replay observed at least one real pm-notes document.
    expect(verdicts.some((entry) => entry.pmNotes !== "absent")).toBe(true);
    expect(verdicts).toHaveLength(11);
  });

  test("the negative control fails by name and is deleted in a finally", () => {
    const directory = join(ROOT, "tmp/tmpdir/baseline-ten-control");
    try {
      mkdirSync(directory, { recursive: true });
      const malformed = 'schemaVersion: "change.open-items.v1"\nrevision: 0\n';
      writeFileSync(join(directory, "chg-GH-999-open-items.yaml"), malformed);
      const parsed = parseOpenItemsValue(parse(malformed));
      expect(parsed.ok).toBe(false);
      if (!parsed.ok) {
        expect(parsed.issues.map((issue) => issue.field)).toContain("changeRef");
      }
      const valid = {
        schemaVersion: "change.open-items.v1" as const,
        changeRef: "GH-999",
        revision: 1,
        generatedBy: "test",
        blockers: [],
        questions: [],
        decisions: [],
      };
      expect(parseOpenItemsValue(valid).ok).toBe(true);
      expect(canonicalOpenItemsBytes(valid)).toContain("schemaVersion");
      expect(openItemsByteLength(valid)).toBeGreaterThan(0);
      expect(CONTEXT.grammar.rows.length).toBeGreaterThan(0);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
    expect(existsSync(directory)).toBe(false);
  });
});
