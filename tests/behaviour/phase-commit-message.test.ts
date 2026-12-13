/**
 * TC-COM-458 — the derived phase commit subject starts lowercase (GH-458
 * AC-04, PROOF-06).
 *
 * A phase title must start with a capitalised declared verb, while the
 * repository's conventional-commit `subject-case` rule rejects a sentence-case
 * subject. The derivation reconciles both: only the subject's post-colon text
 * starts lowercase, and the stored title stays capitalized.
 */
import { describe, expect, test } from "bun:test";
import { COMMIT_MAX_SUBJECT_CHARS } from "../../packages/core/src/contracts/index";
import {
  derivePhaseCommitMessage,
  type PhaseCommitFacts,
} from "../../packages/core/src/domain/index";

const TITLE = "Pin the GH-458 first write and phase commit code";
const EXPECTED_SUBJECT = "chore(GH-458): pin the GH-458 first write and phase commit code";

const facts = (title = TITLE): PhaseCommitFacts => ({
  changeRef: "GH-458",
  phaseId: "PH-01",
  title,
  criteria: ["AC-04"],
  handover: { done: ["the derivation lowercases the subject"], deviations: [] },
});

describe("TC-COM-458 the derived phase subject starts lowercase", () => {
  test("a valid capitalized title derives a lowercase post-colon subject and leaves the facts unchanged", () => {
    const input = facts();
    const before = { ...input, criteria: [...input.criteria], handover: { ...input.handover } };

    const derived = derivePhaseCommitMessage(input, "chore");

    expect(derived.ok).toBe(true);
    if (!derived.ok) return;
    expect(derived.message.subject).toBe(EXPECTED_SUBJECT);
    // The post-colon text is exactly the stored title with its first character
    // lowercased — nothing else about the title changes.
    const postColon = derived.message.subject.slice("chore(GH-458): ".length);
    expect(postColon).toBe(`${TITLE.charAt(0).toLowerCase()}${TITLE.slice(1)}`);
    expect(postColon.charAt(0)).toMatch(/^[a-z]$/u);
    expect(postColon).not.toBe(TITLE);
    // The input facts are not mutated: the stored title stays capitalized.
    expect(input).toEqual(before);
    expect(input.title).toBe(TITLE);
    expect(input.title.charAt(0)).toBe("P");
  });

  test("an invalid lowercase-first title is still refused change.phase.title.invalid", () => {
    const refused = derivePhaseCommitMessage(facts("pin the GH-458 first write"), "chore");

    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.code).toBe("change.phase.title.invalid");
    expect(refused.detail).toContain("capitalised verb");
  });

  test("a title that fits yields a subject at or under the subject cap", () => {
    const derived = derivePhaseCommitMessage(facts(), "chore");

    expect(derived.ok).toBe(true);
    if (!derived.ok) return;
    expect(derived.message.subject).toBe(EXPECTED_SUBJECT);
    expect(derived.message.subject.length).toBeLessThanOrEqual(COMMIT_MAX_SUBJECT_CHARS);
  });
});
