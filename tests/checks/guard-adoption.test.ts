/**
 * TC-GUARD-01 (GH-473, AC-05; PROOF-05) — the four adoption surfaces state the
 * gating fold together: the PM, coder and CEO prompts and the lifecycle guide
 * carry the same canonical clauses, so a surface that loses one fails here
 * rather than drifting silently.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

/** The four surfaces the gating rule is stated on, read by path. */
const SURFACES = [
  ".opencode/agents/pm.md",
  ".opencode/agents/coder.md",
  ".opencode/agents/ceo.md",
  "doc/guides/change-lifecycle.md",
] as const;

/** The four canonical clauses, lower case because both sides are compared so. */
const CANONICAL_PHRASES = [
  "`step done` requires the prior state guard",
  "a red guard blocks the next step",
  "no lane may improvise an evidence bypass",
  "every required gate and the independent review",
] as const;

const missingPhrases = (text: string): readonly string[] => {
  const lowered = text.toLowerCase();
  return CANONICAL_PHRASES.filter((phrase) => !lowered.includes(phrase));
};

describe("TC-GUARD-01 the four adoption surfaces state the gating fold", () => {
  test("each surface carries every canonical phrase, and a surface that loses one reports it", () => {
    const missing = SURFACES.flatMap((surface) =>
      missingPhrases(read(surface)).map((phrase) => `${surface}: ${phrase}`),
    );
    expect(missing).toEqual([]);

    // The check is not vacuous: a surface stripped of the canonical clauses
    // reports exactly the four missing phrases for that path.
    const stripped = SURFACES.map((surface) => `${surface}: ${read(surface)}`)
      .join("\n")
      .replace(/`step done` requires the prior state guard/giu, "step done")
      .replace(/a red guard blocks the next step/giu, "a guard blocks")
      .replace(/no lane may improvise an evidence bypass/giu, "no bypass")
      .replace(/every required gate and the independent review/giu, "every gate");
    expect(missingPhrases(stripped)).toEqual([...CANONICAL_PHRASES]);
  });
});
