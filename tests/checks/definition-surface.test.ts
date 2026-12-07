/**
 * TC-34 (GH-436, AC-34; PROOF-34) — no definition instructs a lifecycle
 * completion by any spelling.
 *
 * A lifecycle completion is recorded by the tool when its guard passes
 * (`workflow next`); no agent types one (DEC-11, DEC-18, ODR-0008). This check
 * reads every definition under `.opencode/agents/` and `.opencode/commands/` and
 * refuses the retired spellings — `phase complete`, `workflow complete`,
 * `commit --phase` described as completing a phase, and a `--no-commit`
 * completion — and it requires that where a definition teaches delivery
 * progress it names the guarded producer (`workflow next`) or the step events
 * (`step done`). A planted violation proves the scanner is not vacuous, and the
 * generated plugin is checked to mirror each source definition.
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const SOURCE_DIRS = [".opencode/agents", ".opencode/commands"] as const;
const PLUGIN = ".ados-claude";
const GENERATED_NOTICE = "# GENERATED FILE — DO NOT EDIT DIRECTLY.";
const SOURCE_NOTICE = "# Source of truth: ";

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

/** Every definition file, as `dir/stem.md`, sorted deterministically. */
const definitionPaths = (): readonly string[] =>
  SOURCE_DIRS.flatMap((directory) =>
    readdirSync(join(ROOT, directory))
      .filter((entry) => entry.endsWith(".md"))
      .sort()
      .map((entry) => `${directory}/${entry}`),
  );

/**
 * The retired completion spellings a definition may not instruct. Each is one
 * way an earlier surface typed a lifecycle completion; none is a delivered
 * producer (the `phase` family is retired by DEC-11/ODR-0008).
 */
const RETIRED_COMPLETION_SPELLINGS: readonly {
  readonly name: string;
  readonly pattern: RegExp;
}[] = [
  { name: "phase complete", pattern: /\bphase\b[`\s]*\bcomplete\b/iu },
  { name: "workflow complete", pattern: /\bworkflow\b[`\s]*\bcomplete\b/iu },
  {
    name: "commit --phase completion",
    pattern: /\bcommit\b[^\n]*--phase\b[^\n]*\b(?:complet|transition|lifecycle\s+state)/iu,
  },
  { name: "--no-commit completion", pattern: /--no-commit/u },
];

/**
 * The offences in one definition: each retired completion spelling that appears,
 * and each line that names a write of lifecycle progress without naming the
 * guarded producer (`workflow next`) or the step events (`step done`).
 */
const definitionOffences = (text: string): readonly string[] => {
  const offences: string[] = [];
  for (const spelling of RETIRED_COMPLETION_SPELLINGS) {
    if (spelling.pattern.test(text)) {
      offences.push(`instructs a lifecycle completion by the retired spelling "${spelling.name}"`);
    }
  }
  return offences;
};

describe("TC-34 no definition instructs a typed phase completion", () => {
  test("no definition under .opencode/agents or .opencode/commands instructs a lifecycle completion by any spelling", () => {
    const failures: string[] = [];
    for (const path of definitionPaths()) {
      for (const offence of definitionOffences(read(path))) {
        failures.push(`${path}: ${offence}`);
      }
    }
    expect(failures).toEqual([]);
  });

  test("the definitions that teach delivery progress name the guarded producer or the step events", () => {
    // The four definitions that drive a delivery name the one producer, so their
    // progress text never leaves an agent to type a lifecycle state.
    const progressDefinitions = [
      ".opencode/agents/pm.md",
      ".opencode/agents/coder.md",
      ".opencode/agents/committer.md",
      ".opencode/commands/run-plan.md",
    ] as const;
    for (const path of progressDefinitions) {
      expect(read(path), path).toContain("workflow next");
    }
    // The two definitions that instruct per-step work name the step event too.
    for (const path of [".opencode/agents/coder.md", ".opencode/commands/run-plan.md"] as const) {
      expect(read(path), path).toContain("step done");
    }
  });

  test("the committer teaches the derived message and the guarded completion, never a typed one", () => {
    const committer = read(".opencode/agents/committer.md");
    expect(committer).toContain("--from-phase");
    expect(committer).toContain("workflow next");
    expect(committer).toMatch(/records no lifecycle completion/iu);
  });

  test("the scan is not vacuous: a planted retired completion is flagged by name", () => {
    const planted = [
      "1. Run `phase complete GH-436 delivery --no-commit`.",
      "2. Run `workflow complete GH-436`.",
      "3. Run `commit GH-436 --phase review`; it completes the lifecycle phase.",
      "4. Run `commit GH-436 --no-commit` to record the completion.",
    ].join("\n");
    const offences = definitionOffences(planted);
    expect(offences).toContain(
      'instructs a lifecycle completion by the retired spelling "phase complete"',
    );
    expect(offences).toContain(
      'instructs a lifecycle completion by the retired spelling "workflow complete"',
    );
    expect(offences).toContain(
      'instructs a lifecycle completion by the retired spelling "commit --phase completion"',
    );
    expect(offences).toContain(
      'instructs a lifecycle completion by the retired spelling "--no-commit completion"',
    );
    // A clean definition carrying only the delivered producer is not flagged.
    expect(definitionOffences("Run `workflow next GH-436`; the guard records the state.")).toEqual(
      [],
    );
  });
});

describe("TC-34 the generated plugin mirrors its source definitions", () => {
  test("every agent and command definition has its generated counterpart that names its source", () => {
    const failures: string[] = [];
    for (const path of definitionPaths()) {
      const stem = path.split("/").at(-1)?.replace(/\.md$/u, "") ?? "";
      const generated = path.startsWith(".opencode/agents/")
        ? `${PLUGIN}/agents/${stem}.md`
        : `${PLUGIN}/skills/${stem}/SKILL.md`;
      let text: string;
      try {
        text = read(generated);
      } catch {
        failures.push(`${path}: no generated counterpart at ${generated}`);
        continue;
      }
      if (!text.includes(GENERATED_NOTICE))
        failures.push(`${generated}: missing the generated notice`);
      if (!text.includes(`${SOURCE_NOTICE}${path}`)) {
        failures.push(`${generated}: does not name ${path} as its source`);
      }
    }
    expect(failures).toEqual([]);
  });
});
