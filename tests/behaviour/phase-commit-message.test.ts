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
const EXPECTED_SUBJECT = "chore(commit): pin the GH-458 first write and phase commit code";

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
    expect(derived.message.message).toMatchObject({
      templateId: "commit.phase.v1",
      templateVersion: "1",
    });
    expect(derived.message.message?.contextHash).toMatch(/^[0-9a-f]{64}$/u);
    const body = derived.message.body ?? "";
    expect(body).toContain("- AC-04");
    expect(body).toContain("- done: the derivation lowercases the subject");
    expect(body).toContain("Refs: GH-458\nPhase: PH-01\nAreas: commit\nGenerated-by: ");
    // The post-colon text is exactly the stored title with its first character
    // lowercased — nothing else about the title changes.
    const postColon = derived.message.subject.slice("chore(commit): ".length);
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

  test("supplied change metadata and operation timestamp flow into the rendered context", () => {
    const derived = derivePhaseCommitMessage(
      {
        ...facts(),
        changeTitle: "Compose messages",
        changeType: "feat",
        revision: 12,
        meta: {
          tool: { name: "jaiship", version: "0.0.0" },
          templateVersion: "1",
          generatedBy: "jaiship/0.0.0+templates/1",
        },
        operationAt: "2026-12-14T00:00:00Z",
      },
      "chore",
    );

    expect(derived.ok).toBe(true);
    if (!derived.ok) return;
    expect(derived.message.subject).toBe(
      "feat(commit): pin the GH-458 first write and phase commit code",
    );
    const body = derived.message.body ?? "";
    expect(body).toContain("Refs: GH-458");
    expect(body).toContain("Phase: PH-01");
    expect(body).toContain("Areas: commit");
    expect(body).toContain("Generated-by: jaiship/0.0.0+templates/1");
    expect(derived.message.message?.templateId).toBe("commit.phase.v1");
  });

  test("a title that fits yields a subject at or under the subject cap", () => {
    const derived = derivePhaseCommitMessage(facts(), "chore");

    expect(derived.ok).toBe(true);
    if (!derived.ok) return;
    expect(derived.message.subject).toBe(EXPECTED_SUBJECT);
    expect(derived.message.subject.length).toBeLessThanOrEqual(COMMIT_MAX_SUBJECT_CHARS);
  });
});

/* GH-521 PH-04 / AC-07 — the two measured title fixtures. */
import { readFileSync } from "node:fs";
import { join } from "node:path";

type PhaseTitleFixture = {
  readonly title: string;
  readonly type: "chore";
  readonly titleLength: number;
  readonly preFixSubjectLength: number;
};

const titleFixtures = JSON.parse(
  readFileSync(join(process.cwd(), "tests/fixtures/message/phase-titles.json"), "utf8"),
) as Record<string, PhaseTitleFixture>;

const expectedFixtureSubjects: Readonly<Record<string, string>> = {
  "GH-487": "chore(commit): deliver the typed message context with every payload and",
  "GH-497": "chore(commit): replace the sanitizer and fix the phase commit subject",
};

describe("TC-12 the GH-487 and GH-497 title fixtures land inside the subject cap", () => {
  for (const [ref, fixture] of Object.entries(titleFixtures)) {
    test(`${ref}: the ${String(fixture.titleLength)}-character title yields a lower-case subject at most 72`, () => {
      expect(fixture.title).toHaveLength(fixture.titleLength);
      expect(`${fixture.type}(${ref}): ${fixture.title}`).toHaveLength(fixture.preFixSubjectLength);
      const derived = derivePhaseCommitMessage(
        {
          changeRef: ref,
          phaseId: "PH-01",
          title: fixture.title,
          criteria: ["AC-07"],
          handover: { done: ["the subject lands"], deviations: [] },
          meta: {
            tool: { name: "jaiship", version: "0.0.0" },
            templateVersion: "1",
            generatedBy: "jaiship/0.0.0+templates/1",
          },
          operationAt: "2026-12-14T00:00:00Z",
        },
        fixture.type,
      );
      expect(derived.ok).toBe(true);
      if (!derived.ok) return;
      expect(derived.message.subject).toBe(expectedFixtureSubjects[ref]);
      expect(derived.message.subject.length).toBeLessThanOrEqual(COMMIT_MAX_SUBJECT_CHARS);
      expect(derived.message.subject.slice("chore(commit): ".length).charAt(0)).toMatch(/^[a-z]$/u);
      const body = derived.message.body ?? "";
      expect(body.replace(/\n/gu, " ")).toContain(fixture.title);
      expect(body).toContain("- AC-07");
      expect(body).toContain("- done: the subject lands");
      expect(body).toContain(`Refs: ${ref}\nPhase: PH-01\nAreas: commit\nGenerated-by:`);
      expect(derived.message.message).toMatchObject({
        templateId: "commit.phase.v1",
        templateVersion: "1",
      });
    });
  }
});

/* GH-521 PH-04 / AC-07 — lint change warns on an untransformable title. */
import type { ContractDocument } from "../../packages/core/src/contracts/index";
import { phaseSubjectWarnings } from "../../packages/core/src/domain/index";

describe("TC-12 lint change accepts the authored title and warns when the subject is weak", () => {
  const documentOf = (title: string): ContractDocument =>
    ({ work: { phases: [{ id: "PH-01", title }] } }) as unknown as ContractDocument;

  test("an authored title whose transformed subject is 18 characters warns without failing", () => {
    const warnings = phaseSubjectWarnings(documentOf("Pin the schema now"));
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.kind).toBe("change.phase.subject.weak");
    expect(warnings[0]?.detail).toContain("18");
  });

  test("a long authored title raises no warning", () => {
    expect(phaseSubjectWarnings(documentOf(TITLE))).toEqual([]);
  });
});
