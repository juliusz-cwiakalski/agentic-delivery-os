/**
 * TC-DOD-001 — the change ships one contract, one author, two retired writers
 * and no separate test plan or plan for later changes (GH-435 F-1, F-9,
 * AC-G1-1, G-1, G-8, DEC-20).
 *
 * The live tree is the subject: one `change.contract.v1` shape with one machine
 * schema whose two stored examples validate, the contract author present and the
 * retired writers gone, the acceptance author shipping tests rather than a
 * test-plan artifact, and every prompt that names an earlier-shape plan or test
 * plan qualifying it. The artifact-line target is a post-merge observation and
 * no case asserts it.
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { parseContractYaml } from "@delivery-os/adapters/file";
import { emitContractDocument, parseContractDocument } from "@delivery-os/core";

const coreRequire = createRequire(new URL("../../packages/core/package.json", import.meta.url));
const Ajv2020 = coreRequire("ajv/dist/2020.js") as new (options: {
  allErrors: boolean;
  strict: boolean;
}) => {
  compile: (
    schema: object,
  ) => ((data: unknown) => boolean) & { errors?: readonly unknown[] | null };
};

const ROOT = process.cwd();
const AGENTS = ".opencode/agents";
const COMMANDS = ".opencode/commands";
const SCHEMA_PATH = "schemas/contract.schema.json";
const CONTRACT_PAGE = "doc/spec/features/feature-contract.md";
const LINE_COUNTS = "tests/fixtures/contract/examples/line-counts.json";
const EXCEPTION_FOLDER_PREFIX = "doc/changes/2026-12";
/** The change folder's marker in the unified change convention. */
const EXCEPTION_FOLDER_MARKER = "--GH-435--";
const EXAMPLES = [
  "doc/planning/concepts/structured-change-artifacts/examples/small-GH-389/chg-GH-389-contract.yaml",
  "doc/planning/concepts/structured-change-artifacts/examples/large-GH-416/chg-GH-416-contract.yaml",
] as const;
/** The seven typed sections the one shape carries, in their declared order. */
const SECTIONS = ["goal", "criteria", "facts", "decisions", "proofs", "work", "flags"] as const;
/** The two writers this change retires; the test-plan writer becomes an author. */
const RETIRED_WRITERS = ["spec-writer", "plan-writer"] as const;
/** The retired test-plan writer's file; its role moved to the acceptance author. */
const RETIRED_TEST_PLAN_WRITER = "test-plan-writer";
/** An earlier-shape artifact a new change no longer carries. */
const EARLIER_SHAPE_FILES = ["-plan.yaml", "-test-plan.md"] as const;

const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

const markdownStems = (directory: string): readonly string[] =>
  readdirSync(join(ROOT, directory))
    .filter((entry) => entry.endsWith(".md"))
    .map((entry) => entry.slice(0, -3))
    .sort();

type Loose = Record<string, unknown>;

const loose = (value: unknown): Loose => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("expected a mapping");
  }
  return value as Loose;
};

const promptFiles = (): readonly { readonly path: string; readonly text: string }[] => [
  ...markdownStems(AGENTS).map((stem) => ({
    path: `${AGENTS}/${stem}.md`,
    text: read(`${AGENTS}/${stem}.md`),
  })),
  ...markdownStems(COMMANDS).map((stem) => ({
    path: `${COMMANDS}/${stem}.md`,
    text: read(`${COMMANDS}/${stem}.md`),
  })),
];

/**
 * A prompt may name an earlier-shape artifact only to say it belongs to the
 * earlier shape: an unqualified requirement is what a new change must not meet.
 */
const unqualifiedEarlierShapeLines = (text: string): readonly string[] =>
  text
    .split("\n")
    .filter((line) => EARLIER_SHAPE_FILES.some((suffix) => line.includes(suffix)))
    .filter((line) => !/earlier shape|legacy/iu.test(line));

describe("TC-DOD-001 the change ships one contract, one author, two retired writers and no separate test plan or plan for later changes", () => {
  test("the change ships one contract, one author, two retired writers and no separate test plan or plan for later changes", () => {
    // 1. One contract shape, one schema, and both stored examples validate.
    const schema = JSON.parse(read(SCHEMA_PATH)) as Loose;
    expect(schema.$id).toBe("change.contract.v1");
    expect(schema.$schema).toBe("https://json-schema.org/draft/2020-12/schema");
    const required = schema.required as readonly string[];
    for (const section of SECTIONS) expect(required, section).toContain(section);
    expect(read(SCHEMA_PATH)).not.toContain("change.open-items.v1");
    expect(read(SCHEMA_PATH)).not.toContain("change.handover.v1");
    const validate = new Ajv2020({ allErrors: true, strict: false }).compile(schema);
    for (const example of EXAMPLES) {
      const document = parseYaml(read(example), { schema: "core", uniqueKeys: true });
      expect(validate(document), `${example}: ${JSON.stringify(validate.errors)}`).toBe(true);
    }

    // 2. The contract author exists and the two retired writers are gone; no
    //    command binds a retired agent.
    const agents = markdownStems(AGENTS);
    expect(agents).toContain("contract-author");
    expect(agents).toContain("acceptance-author");
    for (const retired of RETIRED_WRITERS) expect(agents, retired).not.toContain(retired);
    expect(agents).not.toContain(RETIRED_TEST_PLAN_WRITER);
    const retiredBindings: string[] = [];
    for (const command of markdownStems(COMMANDS)) {
      const match = /^agent:\s*(\S+)\s*$/mu.exec(read(`${COMMANDS}/${command}.md`));
      const bound = match?.[1];
      if (bound !== undefined && [...RETIRED_WRITERS, RETIRED_TEST_PLAN_WRITER].includes(bound)) {
        retiredBindings.push(`${command} → ${bound}`);
      }
    }
    expect(retiredBindings).toEqual([]);

    // 3. The acceptance author ships tests, not a test-plan artifact.
    const acceptance = read(`${AGENTS}/acceptance-author.md`);
    expect(acceptance.length).toBeGreaterThan(0);
    expect(acceptance.toLowerCase()).toContain("acceptance test");
    for (const suffix of EARLIER_SHAPE_FILES) expect(acceptance).not.toContain(suffix);

    // 4. Every prompt that names an earlier-shape artifact qualifies it, and the
    //    control proves the predicate is not vacuous.
    const violating = promptFiles().flatMap((file) =>
      unqualifiedEarlierShapeLines(file.text).map((line) => `${file.path}: ${line}`),
    );
    expect(violating).toEqual([]);
    expect(
      unqualifiedEarlierShapeLines(
        "Write `chg-<workItemRef>-test-plan.md` before the coder starts.",
      ),
    ).toHaveLength(1);
    expect(
      unqualifiedEarlierShapeLines(
        "A change on the earlier shape carries `chg-<workItemRef>-test-plan.md` instead.",
      ),
    ).toEqual([]);

    // 5. The in-change mechanics: this change's own folder is the declared
    //    earlier-shape exception (three documents, no contract), the contract page
    //    carries the seven sections and the four compact rules, and the line
    //    counts are recorded as measured values with no asserted bound.
    const changeFolders = readdirSync(join(ROOT, EXCEPTION_FOLDER_PREFIX)).filter((entry) =>
      entry.includes(EXCEPTION_FOLDER_MARKER),
    );
    expect(changeFolders).toHaveLength(1);
    const folder = readdirSync(join(ROOT, EXCEPTION_FOLDER_PREFIX, changeFolders[0] as string));
    for (const document of ["spec.md", "plan.yaml", "test-plan.md"]) {
      expect(
        folder.some((entry) => entry.endsWith(`-${document}`)),
        document,
      ).toBe(true);
    }
    expect(folder.some((entry) => entry.endsWith("-contract.yaml"))).toBe(false);
    const page = read(CONTRACT_PAGE);
    for (const section of SECTIONS) expect(page, section).toContain(`\`${section}\``);
    expect(page).toContain("Four enforceable rules");
    const counts = loose(JSON.parse(read(LINE_COUNTS)));
    for (const example of ["small", "large"]) {
      const entry = loose(counts[example]);
      expect(typeof entry.before, example).toBe("number");
      expect(typeof entry.after, example).toBe("number");
      expect(entry.target, example).toBeUndefined();
      expect((entry.after as number) < (entry.before as number), example).toBe(true);
    }
    expect(existsSync(join(ROOT, LINE_COUNTS))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// GH-521 PH-06 — the additive closing declaration (AC-18).
// ---------------------------------------------------------------------------

const GH_521_CONTRACT =
  "doc/changes/2026-12/2026-12-13--GH-521--message-composition-service/chg-GH-521-contract.yaml";

const contractYamlPort = {
  parse: (text: string) => {
    const parsed = parseContractYaml(text, "repository-committed", GH_521_CONTRACT);
    return parsed.ok
      ? { ok: true as const, value: parsed.facts.values }
      : { ok: false as const, reason: "parse" as const };
  },
};

describe("TC-DOD-002 the additive deliveryRequest.closes declaration (GH-521 AC-18)", () => {
  test("the schema declares closes as an optional boolean", () => {
    const schema = JSON.parse(read(SCHEMA_PATH)) as Loose;
    const definitions = schema.$defs as Loose;
    const deliveryRequest = definitions.deliveryRequest as Loose;
    expect(deliveryRequest.required).toEqual(["title", "description"]);
    const properties = deliveryRequest.properties as Loose;
    expect((properties.closes as Loose).type).toBe("boolean");
  });

  test("closes round-trips through the parser and the machine render, defaulting to absent", () => {
    const text = read(GH_521_CONTRACT);
    const parsed = parseContractDocument(text, contractYamlPort);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.deliveryRequest).toBeDefined();
    if (parsed.document.deliveryRequest === undefined) return;
    expect(parsed.document.deliveryRequest.closes).toBeUndefined();

    const withCloses = {
      ...parsed.document,
      deliveryRequest: { ...parsed.document.deliveryRequest, closes: true },
    };
    const emitted = emitContractDocument(withCloses);
    expect(emitted).toContain("  closes: true");
    const reparsed = parseContractDocument(emitted, contractYamlPort);
    expect(reparsed.ok).toBe(true);
    if (!reparsed.ok) return;
    expect(reparsed.document.deliveryRequest?.closes).toBe(true);

    const refused = parseContractDocument(
      emitted.replace("  closes: true", '  closes: "yes"'),
      contractYamlPort,
    );
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.failures[0]?.field).toBe("deliveryRequest.closes");
  });
});
