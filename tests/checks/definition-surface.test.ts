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
 *
 * The same file guards the CLI-invocation block: every definition whose body
 * teaches a delivery command opens with it, and no imperative cue is followed by
 * a bare family (`run \`workflow next\``), because a family alone is not a
 * command an agent can run.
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

/**
 * The definitions whose body teaches a delivery command: the ten lifecycle
 * agents and the six command wrappers. Each carries the CLI-invocation block as
 * its first body element, so an agent copying one line into a shell runs the
 * product binary rather than a bare family.
 */
const CLI_INVOCATION_DEFINITIONS = [
  ".opencode/agents/contract-author.md",
  ".opencode/agents/pm.md",
  ".opencode/agents/coder.md",
  ".opencode/agents/readiness-reviewer.md",
  ".opencode/agents/reviewer.md",
  ".opencode/agents/acceptance-author.md",
  ".opencode/agents/doc-syncer.md",
  ".opencode/agents/committer.md",
  ".opencode/agents/ceo.md",
  ".opencode/agents/ceo-assistant.md",
  ".opencode/commands/write-contract.md",
  ".opencode/commands/check-readiness.md",
  ".opencode/commands/run-plan.md",
  ".opencode/commands/review.md",
  ".opencode/commands/review-deep.md",
  ".opencode/commands/sync-docs.md",
] as const;

/** The block's opening tag: absent means the definition teaches a bare family nowhere guarded. */
const CLI_INVOCATION_OPEN = "<cli_invocation>";

/** The four elements a complete block carries; a truncated copy keeps the tag and loses the rule. */
const CLI_INVOCATION_ELEMENTS = ["<binary>", "<prefix>", "<help>", "<efficiency>"] as const;

/**
 * The literal scan from the correction: case-sensitive, so it reads the
 * mid-sentence form only.
 */
const BARE_FAMILY_AFTER_CUE =
  /(?:run|invoke|execute|call|record|use|with|via)\s+`?(?:contract|context|workflow|step|review|obligation|state|plan|blockers|decisions|brief|commit|lint|preflight)\s+[a-z<-]/u;

/**
 * The same question with the blind spot closed: it requires the backtick and
 * ignores case, because the bare forms this guards against opened their
 * sentences ("Run `contract set ...`"), which the literal scan cannot see.
 */
const BACKTICKED_BARE_FAMILY_AFTER_CUE =
  /(?:run|invoke|execute|call|record|use|with|via)\s+`(?:contract|context|workflow|step|review|obligation|state|plan|blockers|decisions|brief|commit|lint|preflight)\s+[a-z<-]/iu;

/**
 * Both tripwires read one line at a time: a construction split across lines is
 * out of reach, and that is the documented limit of a tripwire.
 */
const BARE_FAMILY_TRIPWIRES = [
  { name: "a bare family after an imperative cue", pattern: BARE_FAMILY_AFTER_CUE },
  {
    name: "a backticked bare family after an imperative cue",
    pattern: BACKTICKED_BARE_FAMILY_AFTER_CUE,
  },
] as const;

/** The first non-blank line after the frontmatter: the definition's first body element. */
const firstBodyElement = (text: string): string => {
  const lines = text.split("\n");
  const close = lines.indexOf("---", 1);
  const body = close < 0 ? lines : lines.slice(close + 1);
  return body.find((line) => line.trim().length > 0) ?? "";
};

/** What keeps a definition from naming the binary: a missing or partial block, or a bare invocation. */
const cliInvocationOffences = (text: string): readonly string[] => {
  const offences: string[] = [];
  if (firstBodyElement(text) !== CLI_INVOCATION_OPEN) {
    offences.push("does not open its body with the CLI-invocation block");
  }
  for (const element of CLI_INVOCATION_ELEMENTS) {
    if (!text.includes(element)) offences.push(`the CLI-invocation block lacks ${element}`);
  }
  for (const [index, line] of text.split("\n").entries()) {
    for (const tripwire of BARE_FAMILY_TRIPWIRES) {
      if (tripwire.pattern.test(line)) {
        offences.push(`line ${index + 1} carries ${tripwire.name}`);
      }
    }
  }
  return offences;
};

describe("TC-34 every delivery definition names the binary it invokes", () => {
  test("each delivery definition opens with the complete CLI-invocation block", () => {
    const failures: string[] = [];
    for (const path of CLI_INVOCATION_DEFINITIONS) {
      for (const offence of cliInvocationOffences(read(path))) failures.push(`${path}: ${offence}`);
    }
    expect(failures).toEqual([]);
  });

  test("no definition, affected or not, teaches a backticked family without its binary", () => {
    const failures: string[] = [];
    for (const path of definitionPaths()) {
      const lines = read(path).split("\n");
      for (const [index, line] of lines.entries()) {
        if (BACKTICKED_BARE_FAMILY_AFTER_CUE.test(line)) {
          failures.push(`${path}:${index + 1}: ${line.trim()}`);
        }
      }
    }
    expect(failures).toEqual([]);
  });

  test("the scan is not vacuous: a bare family after a cue is flagged, and a prefixed command is not", () => {
    const text = read(".opencode/agents/pm.md");
    // The delivered definition is clean.
    expect(cliInvocationOffences(text)).toEqual([]);
    // The shape that produced the bare forms is caught by name, at a sentence
    // start and mid-sentence alike.
    const capitalised = cliInvocationOffences(`${text}\n1. Run \`workflow next GH-436\`.\n`);
    expect(capitalised).toHaveLength(1);
    expect(capitalised[0]).toContain("a backticked bare family after an imperative cue");
    const midSentence = cliInvocationOffences(`${text}\n- then run \`workflow next GH-436\`.\n`);
    expect(midSentence).toHaveLength(2);
    // The same line with the binary in front is clean.
    expect(cliInvocationOffences(`${text}\n1. Run \`jaiship workflow next GH-436\`.\n`)).toEqual(
      [],
    );
    // A body that opens on something other than the block is refused: presence is
    // checked, never assumed from a prefixed command alone.
    const withoutBlock = [
      "---",
      "description: a definition without the block",
      "---",
      "",
      "<role>Run `jaiship workflow next GH-1`.</role>",
    ].join("\n");
    expect(cliInvocationOffences(withoutBlock)).toContain(
      "does not open its body with the CLI-invocation block",
    );
  });
});

/**
 * TC-34 (GH-496; AC-03, AC-07; GH-521 AC-11) — the pull-request path reads the
 * message service's rendered text as its only source of the title and body, and
 * that text is rendered from the contract's delivery request. The pin is on
 * stable phrases, never a whole sentence, and it does not constrain the declared
 * compatibility path.
 */
describe("TC-34 the pull-request definitions read the rendered text as their only source", () => {
  test("pr-manager and pm name the message service and deliveryRequest; the independent-generation instruction is absent", () => {
    for (const path of [".opencode/agents/pr-manager.md", ".opencode/agents/pm.md"] as const) {
      const text = read(path);
      expect(text, path).toContain("jaiship message pr");
      expect(text, path).toContain("deliveryRequest");
      expect(text, path).toContain("verbatim");
    }
    const prManager = read(".opencode/agents/pr-manager.md");
    // The stable fragments of the retired instruction: generate the title and
    // body from the branch diff, and create from that generated pair.
    expect(prManager).not.toContain(
      "Generates `tmp/pr/<branchPath>/description.md` from the current branch diff",
    );
    expect(prManager).not.toContain("generated title + body");
    expect(prManager).not.toContain("Review + generate PR/MR title");
  });
});
