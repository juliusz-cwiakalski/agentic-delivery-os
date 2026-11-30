/**
 * TC-CONTRACT-004..006, TC-NORMALIZE-002 — the landing-subject predicate and
 * the repository's loaded commitlint rules agree on the corpus.
 *
 * The configuration is loaded the way the CLI loads it: `@commitlint/load`
 * resolves `commitlint.config.js` and its `parserPreset`, so `lint` receives the
 * preset's `parserOpts`. A rules-only call rejects a breaking header the CLI
 * accepts, so it is never used here. No process is spawned and no rule is
 * reimplemented.
 */
import { describe, expect, test } from "bun:test";
import lint from "@commitlint/lint";
import load from "@commitlint/load";
import {
  COMMIT_TYPES,
  MERGE_LANDING_SUBJECT_REFUSAL_REASONS,
} from "../../packages/core/src/contracts/index";
import {
  decideLandingSubject,
  evaluateLandingSubject,
  LANDING_SUBJECT_CONTRACT,
} from "../../packages/core/src/domain/merge-landing-subject";
import {
  ASSERTED_FAILING_SUBJECT,
  type CorpusEngineVerdict,
  LANDING_SUBJECT_CORPUS,
  type LandingSubjectCorpusCase,
  NORMALIZED_SUBJECT,
} from "../fixtures/merge/landing-subject-corpus";

const ROOT = process.cwd();

const ENGINE = await load({}, { cwd: ROOT });
const PARSER_OPTS = ENGINE.parserPreset?.parserOpts;
const LINT_OPTIONS = PARSER_OPTS === undefined ? {} : { parserOpts: PARSER_OPTS };

type Rules = typeof ENGINE.rules;

type RuleTuple = readonly [number, string?, ...unknown[]];

const isRuleTuple = (value: unknown): value is RuleTuple =>
  Array.isArray(value) && typeof value[0] === "number";

const ruleOf = (rules: Rules, id: string): RuleTuple | undefined => {
  const value = rules[id];
  return isRuleTuple(value) ? value : undefined;
};

const lintWith = async (
  message: string,
  rules: Rules = ENGINE.rules,
): Promise<CorpusEngineVerdict> => {
  const outcome = await lint(message, rules, LINT_OPTIONS);
  return { valid: outcome.valid, rules: outcome.errors.map((error) => error.name) };
};

const sameVerdict = (left: CorpusEngineVerdict, right: CorpusEngineVerdict): boolean =>
  left.valid === right.valid &&
  JSON.stringify([...left.rules].sort()) === JSON.stringify([...right.rules].sort());

/** The predicate's compliance verdict: no violation means compliant. */
const verdictOf = (evaluation: ReturnType<typeof evaluateLandingSubject>): CorpusEngineVerdict => ({
  valid: evaluation.violations.length === 0,
  rules: evaluation.violations,
});

const sorted = (values: readonly string[]): readonly string[] => [...values].sort();

type Disagreement = {
  readonly id: string;
  readonly side: string;
  readonly detail: string;
};

/** Agreement mode: predicate on the candidate vs the engine on the same candidate. */
const agreementDisagreements = async (
  cases: readonly LandingSubjectCorpusCase[],
  rules: Rules,
): Promise<readonly Disagreement[]> => {
  const findings: Disagreement[] = [];
  for (const entry of cases.filter((candidate) => candidate.mode === "agreement")) {
    const evaluation = evaluateLandingSubject(entry.asserted);
    const engine = await lintWith(entry.candidate, rules);
    if (evaluation.kind === "fallback") {
      findings.push({ id: entry.id, side: "predicate", detail: "unexpected fallback" });
      continue;
    }
    if (JSON.stringify(sorted(evaluation.violations)) !== JSON.stringify(sorted(engine.rules))) {
      findings.push({
        id: entry.id,
        side: "rules",
        detail: `predicate ${JSON.stringify(sorted(evaluation.violations))} vs engine ${JSON.stringify(sorted(engine.rules))}`,
      });
    }
    if (!sameVerdict(verdictOf(evaluation), engine)) {
      findings.push({
        id: entry.id,
        side: "verdict",
        detail: `predicate ${evaluation.kind} vs engine valid=${String(engine.valid)}`,
      });
    }
  }
  return findings;
};

/** The declared outcome of one cell, asserted against the predicate and the engine. */
const assertPredicateOnly = async (entry: LandingSubjectCorpusCase): Promise<void> => {
  const evaluation = evaluateLandingSubject(entry.asserted);
  expect(evaluation.kind, entry.id).toBe(entry.predicate.kind);
  expect(sorted(evaluation.violations), `${entry.id}: violations`).toEqual(
    sorted(entry.predicate.violations),
  );
  if (evaluation.kind === "refused") {
    expect(evaluation.reason, `${entry.id}: reason`).toBe(entry.predicate.reason);
    expect(MERGE_LANDING_SUBJECT_REFUSAL_REASONS).toContain(evaluation.reason);
  }
  if (evaluation.kind === "normalized") {
    expect(evaluation.subject, `${entry.id}: normalized subject`).toBe(
      entry.predicate.subject ?? entry.candidate,
    );
    const reEvaluation = evaluateLandingSubject(evaluation.subject);
    expect(reEvaluation.kind, `${entry.id}: re-evaluation`).not.toBe("refused");
    expect(reEvaluation.violations, `${entry.id}: re-evaluation violations`).toEqual([]);
  }
  expect(await lintWith(entry.candidate), `${entry.id}: candidate engine`).toEqual(entry.engine);
  if (entry.engineAsserted !== undefined) {
    expect(await lintWith(entry.asserted), `${entry.id}: asserted engine`).toEqual(
      entry.engineAsserted,
    );
  }
};

describe("TC-CONTRACT-004 the corpus is at least 25 cases and exercises every named cell", () => {
  test("the floor is >= 25 with every named cell present", () => {
    expect(LANDING_SUBJECT_CORPUS.length).toBeGreaterThanOrEqual(25);
    const ids = LANDING_SUBJECT_CORPUS.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const required of [
      "exact-2e00eb268",
      "boundary-100",
      "boundary-101",
      "split-double-space",
      "split-two-tab",
      "leading-space",
      "trailing-space",
      "newline-lowercase",
      "empty-scope",
      "ellipsis",
      "single-full-stop",
      "trailing-colon",
      "quoted-lead",
      "digit-leading",
      "routing-uppercase-type",
      "routing-non-contract-type",
      "routing-plain-sentence",
    ]) {
      expect(ids, required).toContain(required);
    }
    // One case per declared type.
    for (const type of COMMIT_TYPES) {
      expect(ids, type).toContain(`type-${type}`);
    }
  });

  test("every case's candidate is the whitespace-normalized asserted title", () => {
    for (const entry of LANDING_SUBJECT_CORPUS) {
      const collapsed = entry.asserted.replace(/\s+/gu, " ").trim();
      expect(entry.candidate, entry.id).toBe(collapsed);
    }
  });

  test("the exact subject and its normalized form are the declared 121/97 code units", () => {
    expect(ASSERTED_FAILING_SUBJECT.length).toBe(121);
    expect(NORMALIZED_SUBJECT.length).toBe(97);
  });
});

describe("TC-CONTRACT-004 agreement mode: the predicate and the engine agree", () => {
  test("zero disagreements on verdict and rule names over header-bearing candidates", async () => {
    expect(await agreementDisagreements(LANDING_SUBJECT_CORPUS, ENGINE.rules)).toEqual([]);
  });

  test("the exact subject is non-compliant with exactly the engine's two rules", async () => {
    const evaluation = evaluateLandingSubject(ASSERTED_FAILING_SUBJECT);
    expect(evaluation.kind).toBe("normalized");
    expect(sorted(evaluation.violations)).toEqual(["header-max-length", "subject-case"]);
    const engine = await lintWith(ASSERTED_FAILING_SUBJECT);
    expect(sorted(engine.rules)).toEqual(["header-max-length", "subject-case"]);
  });
});

describe("TC-CONTRACT-004 routing mode: no header routes to the fallback and the engine rejects the raw line", () => {
  test("every routing cell routes and the engine rejects its raw line", async () => {
    for (const entry of LANDING_SUBJECT_CORPUS.filter(
      (candidate) => candidate.mode === "routing",
    )) {
      const evaluation = evaluateLandingSubject(entry.asserted);
      expect(evaluation.kind, entry.id).toBe("fallback");
      const engine = await lintWith(entry.asserted);
      expect(engine, entry.id).toEqual(entry.engineAsserted ?? entry.engine);
    }
  });
});

describe("TC-CONTRACT-004 predicate-only and candidate-versus-asserted cells", () => {
  test("every declared predicate-only outcome holds on the asserted line", async () => {
    for (const entry of LANDING_SUBJECT_CORPUS.filter(
      (candidate) => candidate.mode === "predicate-only",
    )) {
      await assertPredicateOnly(entry);
    }
  });

  test("the lowercase newline is non-compliant on the one-line rule alone", async () => {
    const entry = LANDING_SUBJECT_CORPUS.find((candidate) => candidate.id === "newline-lowercase");
    expect(entry).toBeDefined();
    if (entry === undefined) return;
    const evaluation = evaluateLandingSubject(entry.asserted);
    expect(evaluation.violations).toEqual(["one-line"]);
    // The engine accepts it as a multi-line message: only the predicate catches it.
    expect((await lintWith(entry.asserted)).valid).toBe(true);
  });

  test("the raw/candidate split is 101 asserted and 100 candidate", async () => {
    for (const id of ["split-double-space", "split-two-tab"]) {
      const entry = LANDING_SUBJECT_CORPUS.find((candidate) => candidate.id === id);
      expect(entry, id).toBeDefined();
      if (entry === undefined) continue;
      expect(entry.asserted.length, id).toBe(101);
      expect(entry.candidate.length, id).toBe(100);
      expect((await lintWith(entry.asserted)).rules, id).toEqual(["header-max-length"]);
      expect((await lintWith(entry.candidate)).valid, id).toBe(true);
    }
  });
});

describe("TC-CONTRACT-005 the contract values are the installed declared ones", () => {
  test("the eight header-relevant rule values match the loaded configuration", () => {
    expect(ruleOf(ENGINE.rules, "header-max-length")?.[2]).toBe(
      LANDING_SUBJECT_CONTRACT.headerMaxLength,
    );
    expect(ruleOf(ENGINE.rules, "header-trim")?.[1]).toBe(LANDING_SUBJECT_CONTRACT.headerTrim);
    const subjectCase = ruleOf(ENGINE.rules, "subject-case");
    expect(subjectCase?.[1]).toBe(LANDING_SUBJECT_CONTRACT.subjectCase.when);
    expect(subjectCase?.[2]).toEqual(LANDING_SUBJECT_CONTRACT.subjectCase.value);
    expect(ruleOf(ENGINE.rules, "subject-empty")?.[1]).toBe(LANDING_SUBJECT_CONTRACT.subjectEmpty);
    const fullStop = ruleOf(ENGINE.rules, "subject-full-stop");
    expect(fullStop?.[1]).toBe(LANDING_SUBJECT_CONTRACT.subjectFullStop.when);
    expect(fullStop?.[2]).toBe(LANDING_SUBJECT_CONTRACT.subjectFullStop.value);
    const typeCase = ruleOf(ENGINE.rules, "type-case");
    expect(typeCase?.[1]).toBe(LANDING_SUBJECT_CONTRACT.typeCase.when);
    expect(typeCase?.[2]).toBe(LANDING_SUBJECT_CONTRACT.typeCase.value);
    expect(ruleOf(ENGINE.rules, "type-empty")?.[1]).toBe(LANDING_SUBJECT_CONTRACT.typeEmpty);
    const installedTypes = ruleOf(ENGINE.rules, "type-enum")?.[2];
    expect(Array.isArray(installedTypes)).toBe(true);
    if (Array.isArray(installedTypes)) {
      expect(sorted(installedTypes.map((value) => String(value)))).toEqual(
        sorted(LANDING_SUBJECT_CONTRACT.typeEnum),
      );
    }
  });

  test("the type-enum is the same eleven values as COMMIT_TYPES, compared as sorted sets", () => {
    const installed = ruleOf(ENGINE.rules, "type-enum")?.[2];
    expect(Array.isArray(installed)).toBe(true);
    if (!Array.isArray(installed)) return;
    expect(sorted(installed.map((value) => String(value)))).toEqual(sorted(COMMIT_TYPES));
    // The installed order is not the COMMIT_TYPES order, so order equality is wrong.
    expect(installed).not.toEqual([...COMMIT_TYPES]);
  });

  test("the breaking-header cell passes only with the loaded parserOpts", async () => {
    const withOpts = await lintWith("feat(GH-1)!: breaking change");
    expect(withOpts.valid).toBe(true);
    const rulesOnly = await lint("feat(GH-1)!: breaking change", ENGINE.rules);
    expect(rulesOnly.valid).toBe(false);
  });
});

describe("TC-CONTRACT-006 the corpus mutation control breaks a named case", () => {
  const withRule = (id: string, value: RuleTuple): Rules => ({ ...ENGINE.rules, [id]: value });

  test("mutation 1: header-max-length 100 -> 72 breaks the 100-code-unit case", async () => {
    const mutated = withRule("header-max-length", [2, "always", 72]);
    const findings = await agreementDisagreements(LANDING_SUBJECT_CORPUS, mutated);
    expect(findings.some((finding) => finding.id === "boundary-100")).toBe(true);
    // The already-over-bound exact subject stays over 72: the control names the
    // boundary member whose verdict moved, not a case that was always invalid.
    expect(findings.map((finding) => finding.id)).not.toContain("exact-2e00eb268");
  });

  test("mutation 2: dropping subject-case breaks the exact-subject case", async () => {
    const rest: Rules = { ...ENGINE.rules };
    delete rest["subject-case"];
    const findings = await agreementDisagreements(LANDING_SUBJECT_CORPUS, rest);
    expect(findings.some((finding) => finding.id === "exact-2e00eb268")).toBe(true);
    expect(findings.some((finding) => finding.id === "ellipsis-sentence")).toBe(true);
  });

  test("mutation 3: appending a twelfth type makes the engine accept the routing cell", async () => {
    const current = ruleOf(ENGINE.rules, "type-enum")?.[2];
    expect(Array.isArray(current)).toBe(true);
    if (!Array.isArray(current)) return;
    const mutated = withRule("type-enum", [2, "always", [...current, "feature"]]);
    const engine = await lintWith("feature(GH-1): x", mutated);
    expect(engine.valid).toBe(true);
    // The predicate still routes it to the fallback: the disagreement is named.
    expect(evaluateLandingSubject("feature(GH-1): x").kind).toBe("fallback");
  });

  test("the unmutated run stays green", async () => {
    expect(await agreementDisagreements(LANDING_SUBJECT_CORPUS, ENGINE.rules)).toEqual([]);
  });
});

describe("TC-NORMALIZE-002 the producer's normalized subject is accepted by the engine", () => {
  test("the emitted subject is the declared value and lints clean", async () => {
    const decision = decideLandingSubject({
      changeRef: "GH-412",
      sourceRef: "feat/GH-412/parallel-lanes",
      title: ASSERTED_FAILING_SUBJECT,
    });
    expect(decision.kind).toBe("normalized");
    expect(decision.subject).toBe(NORMALIZED_SUBJECT);
    const outcome = await lintWith(decision.subject);
    expect(outcome.valid).toBe(true);
    expect(outcome.rules).toEqual([]);
  });
});
