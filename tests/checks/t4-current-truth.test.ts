/**
 * TC-14 (GH-437 AC-14, PROOF-14) — the current-truth page set this change
 * reconciles names the three change shapes and the earned round, keeps the
 * delivered plan `tier` and pm-notes `variant` while recording the closed #154
 * tier-selection proposal as superseded, and registers the `obligation` family
 * with its reference page.
 *
 * Each page is judged by the phrases it must carry and by a control with one
 * phrase stripped, so a page that silently loses the truth fails by name.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

type Page = {
  readonly path: string;
  readonly phrases: readonly string[];
};

/** The page set PROOF-14 names, each with the truth it must state. */
const PAGES: readonly Page[] = [
  {
    path: "doc/spec/features/feature-plan-schema.md",
    phrases: [
      "| Plan `tier` |",
      "| pm-notes `variant` |",
      "| Change shape | `light`, `flagged` or `phased` |",
      "The plan `tier` and the pm-notes `variant` stay as delivered",
      "The closed #154 tier-selection proposal is superseded by the three shapes",
    ],
  },
  {
    path: "doc/spec/features/feature-quality-gates-and-pr.md",
    phrases: [
      "The aggregate `check` chain is twenty-one steps",
      "`surface-map`",
      "The surface-map check is the merge-base read the delivered `ts-aggregate` job runs; it adds no workflow line",
    ],
  },
  {
    path: "doc/spec/features/feature-verify-change-and-exit-taxonomy.md",
    phrases: [
      "`light` contract requires the `lite` set",
      "`flagged` or `phased` contract the `full` set",
      "the change contract's shape decides",
    ],
  },
  {
    path: "doc/spec/features/feature-workflow-family.md",
    phrases: [
      "parameterized by the light, flagged and phased shapes",
      "a light change runs all but `pre_code_read`",
      "three or more declared phases is `phased`",
    ],
  },
  {
    path: "doc/spec/features/feature-finding-lifecycle.md",
    phrases: [
      "### 3.6 Earned rounds",
      "A round is earned only by a material finding in the round before",
      "`review rounds allowed --allow --reason <text>`",
      "the `process` finding a material `code` finding on a surface the contract does not flag is filed as",
    ],
  },
  {
    path: "doc/spec/features/feature-agents-and-commands.md",
    phrases: [
      "Reader surface and earned rounds",
      "A further reading round is earned only by a round that carried a material finding",
      "`obligation mutate <ref> --id PROOF-<nn>",
      "A second reviewer seat joins round 1 only for a change flagged `security`",
    ],
  },
  {
    path: "doc/spec/features/feature-cli-entrypoint.md",
    phrases: [
      "forty-four families",
      "`doctor` (forty-third) and `archive` (forty-fourth and last)",
      "The command surface carries no `phase` family",
    ],
  },
  {
    path: "doc/guides/change-lifecycle.md",
    phrases: [
      "change shape",
      "`obligation mutate <ref> --id PROOF-<nn> --fault-set <name> --role reviewer`",
      "earned",
    ],
  },
  {
    path: "doc/guides/definition-of-ready.md",
    phrases: ["A `light` change", "Its coder is its first reader", "`flagged` or `phased` change"],
  },
  {
    path: "doc/overview/glossary.md",
    phrases: ["| Change shape |", "| Earned round |", "| Mutation |", "three shapes"],
  },
];

/** The phrases a page is missing; empty means the page states the truth. */
const missingPhrases = (text: string, phrases: readonly string[]): readonly string[] =>
  phrases.filter((phrase) => !text.includes(phrase));

describe("TC-14 current truth names the three shapes and keeps the delivered tier and variant", () => {
  for (const page of PAGES) {
    test(`${page.path} states its declared truth`, () => {
      const text = read(page.path);
      expect(missingPhrases(text, page.phrases)).toEqual([]);
    });
  }

  test("the predicates are non-vacuous: stripping one phrase fails the page by name", () => {
    for (const page of PAGES) {
      const stripped = page.phrases[0] ?? "";
      const control = read(page.path).split(stripped).join("");
      const missing = missingPhrases(control, page.phrases);
      expect(missing, page.path).toEqual([stripped]);
    }
  });

  test("the obligation family is registered with its reference page before message and evidence", () => {
    const page = "doc/planning/oss-tooling/milestones/m6/commands/obligation.md";
    expect(existsSync(join(ROOT, page))).toBe(true);
    const index = read("doc/00-index.md");
    expect(index).toContain(
      "[`obligation` command reference](planning/oss-tooling/milestones/m6/commands/obligation.md)",
    );
    const glossary = read("doc/overview/glossary.md");
    expect(glossary).toContain(
      "`review` and `obligation` — followed by `message` (forty-first), `evidence` (forty-second), `doctor` (forty-third) and `archive` (forty-fourth and last)",
    );
    const entrypoint = read("doc/spec/features/feature-cli-entrypoint.md");
    expect(entrypoint).toContain(
      "`review` is the thirty-ninth, `obligation` the fortieth, `message` the forty-first, `evidence` the forty-second, `doctor` the forty-third and `archive` the forty-fourth and last",
    );
  });
});
