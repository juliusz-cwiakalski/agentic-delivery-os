/**
 * TC-CONTRACT-001..003, TC-NORMALIZE-001, 003..006, 008..010,
 * TC-LANDBYTES-001..004, 006..007, TC-DETERMINISM-001, and the delivered-surface
 * arms of TC-REGRESS-001 (GH-445 F-1..F-4, F-6, NFR-1, NFR-6).
 *
 * The suite pairs the pure decision with the real merge command over the
 * in-process harness: a compliant title is transmitted byte-identically, a
 * non-compliant title is normalized from its whitespace-normalized candidate,
 * a title with no contract header keeps the delivered fallback, and every
 * emitted value is observed only on the landing call.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import lint from "@commitlint/lint";
import load from "@commitlint/load";
import type { CommitSkeleton } from "../../packages/core/src/contracts/index";
import { validateCommitMessage } from "../../packages/core/src/domain/commit-message";
import {
  decideLandingSubject,
  evaluateLandingSubject,
  parseLandingHeader,
} from "../../packages/core/src/domain/merge-landing-subject";
import {
  baseRequest,
  createMergeHarness,
  MERGE_CLOCK_MS,
  MERGE_HEAD,
  type MergeHarness,
  verificationRecord,
} from "../fixtures/merge/harness";
import {
  ASSERTED_FAILING_SUBJECT,
  BOUNDARY_100,
  BOUNDARY_101,
  CORPUS_PREFIX,
  LANDING_SUBJECT_CORPUS,
  NORMALIZED_SUBJECT,
  SPLIT_CANDIDATE,
  SPLIT_DOUBLE_SPACE,
  SPLIT_TWO_TAB,
} from "../fixtures/merge/landing-subject-corpus";

const ROOT = process.cwd();
const MINUTE = 60_000;
const isoAt = (offsetMs: number): string => new Date(MERGE_CLOCK_MS + offsetMs).toISOString();
const FIXED_MESSAGE = "Landed by the delivery lifecycle merge primitive.";

const ENGINE = await load({}, { cwd: ROOT });
const PARSER_OPTS = ENGINE.parserPreset?.parserOpts;
const engineVerdict = async (message: string): Promise<{ valid: boolean; rules: string[] }> => {
  const outcome = await lint(
    message,
    ENGINE.rules,
    PARSER_OPTS === undefined ? {} : { parserOpts: PARSER_OPTS },
  );
  return { valid: outcome.valid, rules: outcome.errors.map((error) => error.name) };
};

const withHarness = async (
  title: string | undefined,
  assertion: (harness: MergeHarness) => Promise<void> | void,
): Promise<void> => {
  const harness = createMergeHarness({
    request: baseRequest(title === undefined ? {} : { title }),
  });
  try {
    harness.seedVerification(verificationRecord({ verifiedAt: isoAt(-2 * MINUTE) }));
    await assertion(harness);
  } finally {
    harness.cleanup();
  }
};

const landedSubject = async (title: string | undefined): Promise<string | undefined> => {
  let subject: string | undefined;
  await withHarness(title, async (harness) => {
    const result = await harness.run();
    expect(result.exitCode, result.stderr).toBe(0);
    subject = harness.landings[0]?.commitTitle;
  });
  return subject;
};

const normalizedFrom = (title: string): string => {
  const decision = decideLandingSubject({
    changeRef: "GH-301",
    sourceRef: "feat/GH-301/merge",
    title,
  });
  if (decision.kind !== "normalized" && decision.kind !== "unchanged") {
    throw new Error(`expected a decided subject, got ${decision.kind}`);
  }
  return decision.subject;
};

describe("TC-CONTRACT-001 the exact failing subject breaks exactly two rules", () => {
  test("the asserted 121-code-unit subject is non-compliant on header-max-length and subject-case", async () => {
    const evaluation = evaluateLandingSubject(ASSERTED_FAILING_SUBJECT);
    expect(ASSERTED_FAILING_SUBJECT.length).toBe(121);
    expect(evaluation.kind).toBe("normalized");
    expect([...evaluation.violations].sort()).toEqual(["header-max-length", "subject-case"]);
    const engine = await engineVerdict(ASSERTED_FAILING_SUBJECT);
    expect(engine.valid).toBe(false);
    expect([...engine.rules].sort()).toEqual(["header-max-length", "subject-case"]);
  });
});

describe("TC-CONTRACT-002 the 100/101 boundary pair", () => {
  test("the prefix is 12 code units and the pair is built on 88/89 description characters", () => {
    expect(CORPUS_PREFIX.length).toBe(12);
    expect(BOUNDARY_100.length).toBe(12 + 88);
    expect(BOUNDARY_101.length).toBe(12 + 89);
    expect(BOUNDARY_100.length).toBe(100);
    expect(BOUNDARY_101.length).toBe(101);
  });

  test("100 is compliant and 101 is not, measured on the asserted header", async () => {
    const compliant = evaluateLandingSubject(BOUNDARY_100);
    expect(compliant.kind).toBe("unchanged");
    expect(compliant.violations).toEqual([]);
    expect(await engineVerdict(BOUNDARY_100)).toEqual({ valid: true, rules: [] });

    const rejected = evaluateLandingSubject(BOUNDARY_101);
    expect(rejected.kind).toBe("refused");
    expect(rejected.reason).toBe("description-unfittable");
    expect(rejected.violations).toEqual(["header-max-length"]);
    expect(await engineVerdict(BOUNDARY_101)).toEqual({
      valid: false,
      rules: ["header-max-length"],
    });
  });
});

describe("TC-CONTRACT-003 header detection routes non-contract shapes to the fallback", () => {
  test("no shape, an uppercase type and a non-contract type are no contract header", () => {
    for (const asserted of [
      "a plain sentence about the change",
      "Feat(GH-1): x",
      "feature(GH-1): x",
    ]) {
      expect(evaluateLandingSubject(asserted).kind, asserted).toBe("fallback");
    }
    // The header-bearing control is not a fallback case.
    const control = evaluateLandingSubject("feat: x");
    expect(control.kind).toBe("unchanged");
    expect(parseLandingHeader("feat: x")?.scope).toBeUndefined();
  });
});

describe("TC-NORMALIZE-001 the exact subject normalizes to the 97-code-unit value at the port", () => {
  test("exactly one landing carries the declared normalized subject", async () => {
    await withHarness(ASSERTED_FAILING_SUBJECT, async (harness) => {
      const result = await harness.run();
      expect(result.exitCode, result.stderr).toBe(0);
      expect(harness.counts.landing).toBe(1);
      const subject = harness.landings[0]?.commitTitle;
      expect(subject).toBe(NORMALIZED_SUBJECT);
      expect(subject?.length).toBe(97);
      expect(evaluateLandingSubject(subject).violations).toEqual([]);
      // The request identity survives and the title is never written back.
      expect(harness.landings[0]?.deliveryRequest.entityId).toBe("99");
    });
  });
});

describe("TC-NORMALIZE-003 a leading or trailing space is trimmed, then evaluated", () => {
  test("the space is not carried", async () => {
    const cases = [
      { title: " feat(GH-349): leading space", expected: "feat(GH-349): leading space" },
      { title: "feat(GH-349): trailing space ", expected: "feat(GH-349): trailing space" },
      { title: "  feat(GH-349): both  ", expected: "feat(GH-349): both" },
      { title: "\tfeat(GH-349): leading tab", expected: "feat(GH-349): leading tab" },
    ];
    for (const entry of cases) {
      expect(await landedSubject(entry.title), entry.title).toBe(entry.expected);
    }
  });
});

describe("TC-NORMALIZE-004 em/en dashes become '-' and lookalikes survive", () => {
  test("U+2013/U+2014 are replaced; U+2012/U+2015/U+2212 survive", async () => {
    const dashes = "feat(GH-1): Lanes \u2014 a \u2013 lease";
    const emittedDashes = await landedSubject(dashes);
    expect(emittedDashes).toBe("feat(GH-1): lanes - a - lease");
    expect(emittedDashes).not.toContain("\u2014");
    expect(emittedDashes).not.toContain("\u2013");

    const lookalikes = "feat(GH-1): Lan\u2012es \u2015 a \u2212 b";
    const emittedLookalikes = await landedSubject(lookalikes);
    expect(emittedLookalikes).toBe("feat(GH-1): lan\u2012es \u2015 a \u2212 b");
    expect((await engineVerdict(emittedLookalikes ?? "")).valid).toBe(true);
  });
});

describe("TC-NORMALIZE-005 whitespace runs, tabs and newlines collapse to one line", () => {
  const cases = [
    { title: "feat(GH-1): Repair    the parser", reason: "subject-case" },
    { title: "feat(GH-1): Repair\tthe parser", reason: "subject-case" },
    { title: "feat(GH-1): Repair\nthe parser", reason: "one-line and subject-case" },
    { title: "feat(GH-1): repair\nthe parser", reason: "one-line alone" },
    { title: "feat(GH-1): Repair\r\nthe parser", reason: "one-line and subject-case" },
  ];

  test("every non-compliant whitespace shape lands on one line", async () => {
    for (const entry of cases) {
      const subject = await landedSubject(entry.title);
      expect(subject, entry.reason).toBe("feat(GH-1): repair the parser");
      expect(subject?.split("\n")).toHaveLength(1);
      expect(subject).not.toContain("\t");
      expect(subject).not.toContain("\r");
      expect(subject).not.toContain("  ");
      expect((await engineVerdict(subject ?? "")).valid, entry.title).toBe(true);
    }
  });

  test("a compliant single-space control is byte-identical", async () => {
    expect(await landedSubject("feat(GH-1): a b c")).toBe("feat(GH-1): a b c");
  });
});

describe("TC-NORMALIZE-006 truncation cuts at a word boundary and strips a trailing punctuation", () => {
  const truncatedCase = (punctuation: string): string =>
    `${CORPUS_PREFIX}${"a".repeat(87)}${punctuation} ${"b".repeat(20)}`;

  test("a trailing comma, colon, or hyphen is stripped and the length is <= 100", async () => {
    for (const punctuation of [",", ":", "-"]) {
      const title = truncatedCase(punctuation);
      expect(title.length).toBeGreaterThan(100);
      const subject = await landedSubject(title);
      expect(subject?.length, punctuation).toBeLessThanOrEqual(100);
      expect(subject?.endsWith(punctuation), punctuation).toBe(false);
      expect([...(subject ?? "")].at(-1)).toBe("a");
      expect((await engineVerdict(subject ?? "")).valid, punctuation).toBe(true);
    }
  });

  test("an ordinary word boundary keeps the final word", async () => {
    const title = `${CORPUS_PREFIX}${"a".repeat(40)} ${"b".repeat(40)} ${"c".repeat(40)}`;
    const subject = await landedSubject(title);
    expect(subject?.length).toBeLessThanOrEqual(100);
    expect([...(subject ?? "")].at(-1)).toBe("b");
  });

  test("an exactly-100-code-unit header is not cut", async () => {
    expect(await landedSubject(BOUNDARY_100)).toBe(BOUNDARY_100);
  });
});

describe("TC-NORMALIZE-008 the prefix is preserved and the first-character lowering is locale-independent", () => {
  test("the breaking marker, a hyphenated scope and a numeric scope survive byte-for-byte", async () => {
    const cases = [
      { title: "feat(GH-1)!: Breaking change", expected: "feat(GH-1)!: breaking change" },
      {
        title: "fix(merge-transaction): Repair case",
        expected: "fix(merge-transaction): repair case",
      },
      { title: "feat(GH-412): Mixed case", expected: "feat(GH-412): mixed case" },
    ];
    for (const entry of cases) {
      expect(await landedSubject(entry.title), entry.title).toBe(entry.expected);
    }
  });

  test("ASCII I lowers to i, never the Turkish dotless ı", async () => {
    const subject = await landedSubject("feat(GH-1): Istanbul lanes");
    expect(subject).toBe("feat(GH-1): istanbul lanes");
    expect([...(subject ?? "")][12]).toBe("i");
    expect(subject).not.toContain("\u0131");
  });

  test("U+0130 lowers to two code units (i + combining dot)", async () => {
    const subject = await landedSubject("feat(GH-1): \u0130stanbul lanes");
    expect(subject).toBe("feat(GH-1): i\u0307stanbul lanes");
    expect(subject?.length).toBe("feat(GH-1): \u0130stanbul lanes".length + 1);
    expect((await engineVerdict(subject ?? "")).valid).toBe(true);
  });
});

describe("TC-NORMALIZE-009 the decision order: detection on the candidate, compliance on the asserted title", () => {
  test("detection on the asserted bytes fails where the candidate carries the header", async () => {
    for (const [asserted, candidate] of [
      [" feat(GH-349): leading space", "feat(GH-349): leading space"],
      ["feat(GH-1): Repair\nthe parser", "feat(GH-1): Repair the parser"],
    ]) {
      expect(parseLandingHeader(asserted), asserted).toBeUndefined();
      expect(parseLandingHeader(candidate), candidate).toBeDefined();
    }
  });

  test("the repaired candidate is what lands", async () => {
    expect(await landedSubject(" feat(GH-349): leading space")).toBe("feat(GH-349): leading space");
    expect(await landedSubject("feat(GH-1): Repair\nthe parser")).toBe(
      "feat(GH-1): repair the parser",
    );
  });
});

describe("TC-NORMALIZE-010 the raw-101/candidate-100 split lands the candidate", () => {
  test("the split fixtures are constructed at exactly 101 asserted / 100 candidate", () => {
    for (const asserted of [SPLIT_DOUBLE_SPACE, SPLIT_TWO_TAB]) {
      expect(asserted.length).toBe(101);
      expect(asserted.replace(/\s+/gu, " ").trim().length).toBe(100);
    }
    expect(SPLIT_CANDIDATE.length).toBe(100);
  });

  test("the 100-code-unit candidate lands and the 101-code-unit bytes never transmit", async () => {
    for (const asserted of [SPLIT_DOUBLE_SPACE, SPLIT_TWO_TAB]) {
      const subject = await landedSubject(asserted);
      expect(subject).toBe(SPLIT_CANDIDATE);
      expect(subject).not.toBe(asserted);
      expect(subject?.length).toBe(100);
      expect(subject).not.toContain("\t");
      expect(subject).not.toContain("  ");
      expect(evaluateLandingSubject(subject).violations).toEqual([]);
      expect((await engineVerdict(subject ?? "")).valid).toBe(true);
    }
  });

  test("the no-run 100-code-unit control lands byte-identically", async () => {
    expect(await landedSubject(BOUNDARY_100)).toBe(BOUNDARY_100);
  });
});

describe("TC-LANDBYTES-001 a compliant title is transmitted byte-identically with the fixed message", () => {
  test("the clean path keeps its exact bytes and the one fixed message", async () => {
    await withHarness("feat(GH-349): crafted subject", async (harness) => {
      const result = await harness.run();
      expect(result.exitCode, result.stderr).toBe(0);
      expect(harness.counts.landing).toBe(1);
      expect(harness.landings[0]?.commitTitle).toBe("feat(GH-349): crafted subject");
      expect(harness.landings[0]?.commitMessage).toBe(FIXED_MESSAGE);
    });
  });
});

describe("TC-LANDBYTES-002 absent, empty and whitespace-only titles transmit exactly the fallback", () => {
  test("every no-title form transmits the same fallback bytes", async () => {
    const expected = "merge(GH-301): squash feat/GH-301/merge";
    for (const title of [undefined, "", " ", "\t\n "]) {
      expect(await landedSubject(title), JSON.stringify(title)).toBe(expected);
    }
  });
});

describe("TC-LANDBYTES-003 no-header shapes land on the fallback with no refusal", () => {
  test("each no-header title transmits the fallback and exits 0", async () => {
    for (const title of ["feature(GH-1): x", "Feat(GH-1): x", "a title with no header shape"]) {
      await withHarness(title, async (harness) => {
        const result = await harness.run();
        expect(result.exitCode, title).toBe(0);
        expect(harness.landings[0]?.commitTitle, title).toBe(
          "merge(GH-301): squash feat/GH-301/merge",
        );
        expect(result.envelope?.error, title).toBeUndefined();
      });
    }
  });
});

describe("TC-LANDBYTES-004 the fallback is the declared residual, never asserted to lint clean", () => {
  test("the fallback keeps its literal form and is not normalized or re-evaluated", async () => {
    const subject = await landedSubject(undefined);
    expect(subject).toBe("merge(GH-301): squash feat/GH-301/merge");
    expect(subject?.length).toBe("merge(GH-301): squash feat/GH-301/merge".length);
    expect(subject?.startsWith("merge(")).toBe(true);
    // The fallback's `merge` type is outside the eleven-value type-enum: its
    // non-conformance is the declared residual (DEC-7, RSK-6), so no cell here
    // asserts that it lints clean.
    const engine = await engineVerdict(subject ?? "");
    expect(engine.valid).toBe(false);
    expect(engine.rules).toContain("type-enum");
  });
});

describe("TC-LANDBYTES-006 an empty scope is a contract header and lands byte-identically", () => {
  test("feat(): x is a contract header with no scope", () => {
    const parsed = parseLandingHeader("feat(): x");
    expect(parsed).toEqual({ type: "feat", scope: undefined, breaking: false, description: "x" });
    const evaluation = evaluateLandingSubject("feat(): x");
    expect(evaluation.kind).toBe("unchanged");
    expect(evaluation.violations).toEqual([]);
  });

  test("the exact bytes land and the engine accepts them", async () => {
    await withHarness("feat(): x", async (harness) => {
      const result = await harness.run();
      expect(result.exitCode, result.stderr).toBe(0);
      expect(harness.landings[0]?.commitTitle).toBe("feat(): x");
      expect((await engineVerdict("feat(): x")).valid).toBe(true);
    });
  });

  test("the shared commit parser still rejects the empty scope and stays unexported", () => {
    const skeleton: CommitSkeleton = {
      ref: "GH-1",
      refSource: "argument",
      type: "feat",
      scope: "GH-1",
      breaking: false,
    };
    const validation = validateCommitMessage({
      draft: { subject: "feat(): x", breaking: false },
      skeleton,
      requiresBody: false,
    });
    expect(validation.valid).toBe(false);
    expect(validation.errors.join(" ")).toContain("not a conventional header");
    const source = readFileSync(join(ROOT, "packages/core/src/domain/commit-message.ts"), "utf8");
    expect(source).not.toMatch(/export\s+(?:const|function)\s+parseHeader/u);
    expect(source).toContain("[^)]+");
  });
});

describe("TC-LANDBYTES-007 a compliant double space and uppercase scope are transmitted byte-identically", () => {
  test("neither is collapsed, trimmed or re-cased", async () => {
    const cases = ["feat(GH-349): crafted  subject", "feat(GH-349): keep GH-349 upper case"];
    for (const title of cases) {
      expect(await landedSubject(title), title).toBe(title);
      expect((await engineVerdict(title)).valid, title).toBe(true);
    }
  });
});

describe("TC-REGRESS-001 the delivered landing surface is preserved", () => {
  test("the strategy is squash, the expected head is the verified head, and the message is fixed", async () => {
    await withHarness("feat(GH-349): crafted subject", async (harness) => {
      await harness.run();
      const landing = harness.landings[0];
      expect(landing?.strategy).toBe("squash");
      expect(landing?.expectedHeadSha).toBe(MERGE_HEAD);
      expect(landing?.commitMessage).toBe(FIXED_MESSAGE);
      expect(landing?.commitMessage?.split("\n")).toHaveLength(1);
    });
  });
});

describe("TC-DETERMINISM-001 twenty runs are byte-identical and a changed title differs", () => {
  test("the subject and the refusal are stable over 20 runs", async () => {
    const subjects = new Set<string>();
    for (let run = 0; run < 20; run += 1) {
      subjects.add(normalizedFrom(ASSERTED_FAILING_SUBJECT));
    }
    expect(subjects.size).toBe(1);
    expect([...subjects][0]).toBe(NORMALIZED_SUBJECT);

    const changed = normalizedFrom(ASSERTED_FAILING_SUBJECT.replace("M4-S41", "M5-S41"));
    expect(changed).not.toBe(NORMALIZED_SUBJECT);
  });

  test("the refusal identity and reason are stable over 20 runs", () => {
    const refusedTitle = "feat(GH-1): " + "x".repeat(120);
    const outcomes = new Set<string>();
    for (let run = 0; run < 20; run += 1) {
      const decision = decideLandingSubject({
        changeRef: "GH-1",
        sourceRef: "feat/GH-1/x",
        title: refusedTitle,
      });
      if (decision.kind !== "refused") {
        throw new Error(`expected a refusal, got ${decision.kind}`);
      }
      outcomes.add(`merge.landing-subject-unusable:${decision.reason}`);
    }
    expect(outcomes.size).toBe(1);
    expect([...outcomes][0]).toBe("merge.landing-subject-unusable:description-unfittable");
  });

  test("the first description character is U+0069 over 20 runs, never U+0131", () => {
    for (let run = 0; run < 20; run += 1) {
      const subject = normalizedFrom("feat(GH-1): Istanbul lanes");
      const description = subject.slice("feat(GH-1): ".length);
      expect(description.charAt(0)).toBe("i");
      expect(description.charAt(0)).not.toBe("\u0131");
    }
  });

  test("every corpus case decides deterministically", () => {
    for (const entry of LANDING_SUBJECT_CORPUS) {
      const first = decideLandingSubject({
        changeRef: "GH-1",
        sourceRef: "feat/GH-1/x",
        title: entry.asserted,
      });
      const second = decideLandingSubject({
        changeRef: "GH-1",
        sourceRef: "feat/GH-1/x",
        title: entry.asserted,
      });
      expect(second, entry.id).toEqual(first);
    }
  });
});
