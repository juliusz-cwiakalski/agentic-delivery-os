/**
 * TC-10 (GH-437 AC-10, PROOF-10) — the pre-code reader prompt instructs
 * reproduction of the ticket, the reviewer prompt instructs mutation through
 * `obligation mutate`, and the regenerated plugin carries the same instructions
 * as its `.opencode` sources.
 *
 * Each surface is judged by one predicate and the predicate is proven non-vacuous
 * on a control with the instruction stripped. The plugin arm compares the
 * generated instruction lines with their source lines, so a stale generated tree
 * that dropped the new surface fails by name; the full byte-for-byte currency of
 * the tree is the delivered `contract-plugin-current` suite.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const READER = ".opencode/agents/readiness-reviewer.md";
const REVIEWER = ".opencode/agents/reviewer.md";
const PLUGIN_READER = ".ados-claude/agents/readiness-reviewer.md";
const PLUGIN_REVIEWER = ".ados-claude/agents/reviewer.md";

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

/** The lines the reader instruction must carry; each is checked verbatim. */
const READER_LINES = [
  "<reproduce_before_judging>",
  "reproduce the ticket's reported behavior and facts",
  "Record what reproduction established and what it could not",
  "A fact you could not check is a gap, never an assumption",
] as const;

/** The lines the reviewer mutation instruction must carry. */
const REVIEWER_LINES = [
  "<reproduce_and_mutate>",
  "Reproduce the change locally before judging it",
  "Request mutation or the removal check instead of performing it",
  "`jaiship obligation mutate <workItemRef> --id PROOF-<nn> [--fault-set <name>] --role reviewer`",
  "The role is `reviewer`; every other role is refused",
] as const;

/** What a surface is missing; empty means the surface carries every instruction. */
const missingLines = (text: string, lines: readonly string[]): readonly string[] =>
  lines.filter((line) => !text.includes(line));

describe("TC-10 the pre-code reader reproduces and the reviewer mutates", () => {
  test("the pre-code reader prompt instructs reproduction before judging", () => {
    const text = read(READER);
    expect(missingLines(text, READER_LINES)).toEqual([]);
    // The instruction is a block of its own, not a stray sentence.
    const block = text.slice(
      text.indexOf("<reproduce_before_judging>"),
      text.indexOf("</reproduce_before_judging>"),
    );
    expect(block).toContain("Judge only on what reproduction established");
  });

  test("the reviewer prompt instructs mutation through the obligation family", () => {
    const text = read(REVIEWER);
    expect(missingLines(text, REVIEWER_LINES)).toEqual([]);
    const block = text.slice(
      text.indexOf("<reproduce_and_mutate>"),
      text.indexOf("</reproduce_and_mutate>"),
    );
    expect(block).toContain(
      "records leg mutant with an evidence reference plus a `gate.run` audit event",
    );
  });

  test("the predicates are non-vacuous: a stripped surface fails naming the line", () => {
    const reader = read(READER).replace("reproduce the ticket's reported behavior and facts", "");
    expect(missingLines(reader, READER_LINES)).toEqual([
      "reproduce the ticket's reported behavior and facts",
    ]);
    const reviewer = read(REVIEWER).replace(/`jaiship obligation mutate[^`]+`/u, "");
    expect(missingLines(reviewer, REVIEWER_LINES)).toEqual([
      "`jaiship obligation mutate <workItemRef> --id PROOF-<nn> [--fault-set <name>] --role reviewer`",
    ]);
  });

  test("the regenerated plugin carries the same reader and reviewer instructions", () => {
    expect(missingLines(read(PLUGIN_READER), READER_LINES)).toEqual([]);
    expect(missingLines(read(PLUGIN_REVIEWER), REVIEWER_LINES)).toEqual([]);
    // The generated tree names its source and is regenerated from it, so the
    // instruction cannot be hand-edited in the plugin alone.
    expect(read(PLUGIN_READER)).toContain(`# Source of truth: ${READER}`);
    expect(read(PLUGIN_REVIEWER)).toContain(`# Source of truth: ${REVIEWER}`);
  });
});
