/**
 * AC-01/AC-21 mandatory set and DEC-21 `contextFor` (PROOF-01): the role's set is
 * held by the tool, a phase may widen it and never remove a mandatory section,
 * and `contextFor` is parsed from the stored contract as the schema accepts it.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  type ContextCommandRuntime,
  createContextCommandDefinition,
} from "../../packages/cli/src/commands/context";
import {
  CONTEXT_BUNDLE_MANDATORY_SECTIONS,
  CONTEXT_BUNDLE_SECTION_ORDER,
  type ContractDocument,
  type ContractWorkPhase,
} from "../../packages/core/src/contracts/index";
import {
  buildContextBundle,
  contextSectionValues,
  selectBundleSections,
} from "../../packages/core/src/domain/context-bundle";
import { parseContractValue } from "../../packages/core/src/domain/contract-document";

const basePhase = (overrides: Partial<ContractWorkPhase> = {}): ContractWorkPhase => ({
  id: "PH-02",
  title: "Build the bundle",
  goal: "serve the bundle",
  criteria: ["AC-01"],
  paths: [],
  steps: [],
  verify: [],
  dependsOn: [],
  handsOver: { required: false, nextInputs: [] },
  ...overrides,
});

const makeDocument = (phase: ContractWorkPhase): ContractDocument => ({
  schemaVersion: "change.contract.v1",
  changeRef: "GH-436",
  revision: 7,
  generatedBy: "test",
  title: "A test change",
  kind: "feature",
  goal: {
    statement: "Serve a bundle to each role",
    docs: "none",
    scope: { in: ["a bundle"], interfaces: [] },
    nonGoals: [],
  },
  criteria: [{ id: "AC-01", type: "example", statement: "the bundle is served" }],
  facts: [],
  decisions: { taken: [], openQuestions: [] },
  proofs: { obligations: [], tests: [] },
  work: { phases: [phase], commands: [] },
  flags: { active: [], removed: [], risks: [] },
});

describe("AC-01 the mandatory set is held by the tool", () => {
  test("a role's declared mandatory set is served in the declared order", () => {
    const sections = selectBundleSections("coder", makeDocument(basePhase()), "PH-02");
    const expected = CONTEXT_BUNDLE_SECTION_ORDER.filter((section) =>
      (CONTEXT_BUNDLE_MANDATORY_SECTIONS.coder as readonly string[]).includes(section),
    );
    expect(sections).toEqual(expected);
  });

  test("contextFor widens the set and never removes a mandatory section", () => {
    const phase = basePhase({
      contextFor: { coder: { include: ["notes"], exclude: ["goal"] } },
    });
    const sections = selectBundleSections("coder", makeDocument(phase), "PH-02");
    expect(sections).toContain("notes");
    // `goal` is mandatory for the coder: the exclusion is ignored.
    expect(sections).toContain("goal");
    expect(sections).toEqual(
      CONTEXT_BUNDLE_SECTION_ORDER.filter((section) => sections.includes(section)),
    );
  });

  test("contextFor excludes a non-mandatory section it did not inherit", () => {
    const phase = basePhase({
      contextFor: { coder: { include: ["notes", "facts"], exclude: ["facts"] } },
    });
    const sections = selectBundleSections("coder", makeDocument(phase), "PH-02");
    expect(sections).toContain("notes");
    expect(sections).not.toContain("facts");
  });

  test("a refused card serves no section rather than a reduced set", () => {
    const document: ContractDocument = {
      ...makeDocument(basePhase()),
      criteria: [{ id: "AC-01", type: "example", statement: "the export prints JSON" }],
      proofs: {
        obligations: [
          {
            id: "PROOF-01",
            criterion: "AC-01",
            establishes: "the export prints JSON",
            observable: "one document",
            predicate: "one JSON document",
            method: "test",
            notProven: "nothing",
            test: "TC-01",
            expectedOnBase: "green",
            requiredForMerge: true,
          },
        ],
        tests: [{ id: "TC-01", path: "tests/x.test.ts", case: "the export prints JSON" }],
      },
    };
    const bundle = buildContextBundle({
      document,
      role: "coder",
      state: "delivery",
      phase: "PH-02",
      ticket: {
        title: "GH-436",
        body: "a script parses progress lines",
        checks: [
          { id: "CHK-01", statement: "the export prints JSON" },
          { id: "CHK-02", statement: "the import takes the same flag" },
        ],
      },
    });
    expect(bundle.refusal?.check).toBe("CHK-02");
    // The tool-held set is not partially served: a refused bundle carries none
    // of it, so no reader starts on a card that does not cover the ticket.
    expect(bundle.sections).toEqual([]);
    expect(bundle.missing).toEqual([]);
  });
});

describe("the notes section is filtered to the served role", () => {
  const PM_NOTE = { name: "dispatch-order", text: "dispatch acceptance first", readBy: ["pm"] };
  const REVIEWER_NOTE = { name: "review-focus", text: "read the guard", readBy: ["reviewer"] };
  const ARCHIVED_NOTE = {
    name: "old-note",
    text: "already archived",
    readBy: ["pm"],
    archived: true as const,
  };

  const documentWithNotes = (
    phaseOverrides: Partial<ContractWorkPhase> = {},
  ): ContractDocument => ({
    ...makeDocument(basePhase(phaseOverrides)),
    notes: [PM_NOTE, REVIEWER_NOTE, ARCHIVED_NOTE],
  });

  test("a role is served exactly the non-archived notes whose readBy names it", () => {
    const document = documentWithNotes();
    const pmValues = contextSectionValues({ document, role: "pm", state: "delivery" });
    expect(pmValues.notes).toEqual([PM_NOTE]);
    const reviewerValues = contextSectionValues({ document, role: "reviewer", state: "delivery" });
    expect(reviewerValues.notes).toEqual([REVIEWER_NOTE]);
  });

  test("an unaddressed role receives no notes value and reads the served notes section as missing", () => {
    const document = documentWithNotes({ contextFor: { coder: { include: ["notes"] } } });
    const coderValues = contextSectionValues({ document, role: "coder", state: "delivery" });
    expect(coderValues.notes).toBeUndefined();
    const bundle = buildContextBundle({
      document,
      role: "coder",
      state: "delivery",
      phase: "PH-02",
    });
    expect(bundle.sections).toContain("notes");
    expect(bundle.missing).toContainEqual({
      section: "notes",
      reason: "the contract carries no notes section",
    });
  });

  test("the pm bundle carries the pm-addressed note and never an archived or reviewer note", () => {
    const bundle = buildContextBundle({
      document: documentWithNotes(),
      role: "pm",
      state: "delivery",
    });
    expect(bundle.sections).toContain("notes");
    expect(bundle.missing.map((item) => item.section)).not.toContain("notes");
  });

  test("a role whose served set excludes notes receives no notes section", () => {
    const bundle = buildContextBundle({
      document: documentWithNotes(),
      role: "coder",
      state: "delivery",
    });
    expect(bundle.sections).not.toContain("notes");
    expect(bundle.missing.map((item) => item.section)).not.toContain("notes");
  });
});

describe("AC-02 the pm mandatory set carries notes beside its previous sections", () => {
  test("the pm mandatory set equals its previous sections plus notes", () => {
    expect([...CONTEXT_BUNDLE_MANDATORY_SECTIONS.pm].sort()).toEqual(
      ["ticket", "decisions", "flags", "handover", "state", "notes"].sort(),
    );
  });

  test("no other role's mandatory set carries notes", () => {
    for (const role of Object.keys(CONTEXT_BUNDLE_MANDATORY_SECTIONS)) {
      if (role === "pm") continue;
      expect([
        ...(CONTEXT_BUNDLE_MANDATORY_SECTIONS[
          role as keyof typeof CONTEXT_BUNDLE_MANDATORY_SECTIONS
        ] as readonly string[]),
      ]).not.toContain("notes");
    }
  });

  test("contextFor widens a set and never removes a mandatory section, and an exclusion naming notes for pm is ignored", () => {
    const phase = basePhase({
      contextFor: {
        pm: { include: ["facts"], exclude: ["notes", "handover"] },
        runner: { include: ["ticket"] },
      },
    });
    const document = makeDocument(phase);
    const pmSections = selectBundleSections("pm", document, "PH-02");
    expect(pmSections).toContain("notes");
    expect(pmSections).toContain("facts");
    expect(pmSections).toContain("handover");
    const runnerSections = selectBundleSections("runner", document, "PH-02");
    expect(runnerSections).toContain("ticket");
    expect(runnerSections).toContain("proofs");
  });
});

describe("DEC-21 contextFor is parsed as the schema accepts it", () => {
  test("a phase contextFor is parsed into the typed document", () => {
    const raw = {
      schemaVersion: "change.contract.v1",
      changeRef: "GH-436",
      revision: 3,
      generatedBy: "test",
      title: "t",
      kind: "feature",
      goal: { statement: "s", docs: "none", scope: { in: ["a"], interfaces: [] }, nonGoals: [] },
      criteria: [{ id: "AC-01", type: "example", statement: "x" }],
      facts: [],
      decisions: { taken: [], openQuestions: [] },
      proofs: { obligations: [], tests: [] },
      work: {
        phases: [
          {
            id: "PH-02",
            title: "t",
            goal: "g",
            criteria: ["AC-01"],
            paths: [],
            steps: [],
            verify: [],
            dependsOn: [],
            handover: { required: false, nextInputs: [] },
            contextFor: { coder: { include: ["notes"], exclude: ["goal"] } },
          },
        ],
      },
      flags: { active: [], removed: [], risks: [] },
    };
    const parsed = parseContractValue(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.document.work.phases[0]?.contextFor?.coder).toEqual({
      include: ["notes"],
      exclude: ["goal"],
    });
  });

  test("an undeclared role in contextFor is refused", () => {
    const parsed = parseContractValue({
      schemaVersion: "change.contract.v1",
      changeRef: "GH-436",
      revision: 3,
      generatedBy: "test",
      title: "t",
      kind: "feature",
      goal: { statement: "s", docs: "none", scope: { in: ["a"], interfaces: [] }, nonGoals: [] },
      criteria: [{ id: "AC-01", type: "example", statement: "x" }],
      facts: [],
      decisions: { taken: [], openQuestions: [] },
      proofs: { obligations: [], tests: [] },
      work: {
        phases: [
          {
            id: "PH-02",
            title: "t",
            goal: "g",
            criteria: ["AC-01"],
            paths: [],
            steps: [],
            verify: [],
            dependsOn: [],
            handover: { required: false, nextInputs: [] },
            contextFor: { nobody: { include: ["notes"] } },
          },
        ],
      },
      flags: { active: [], removed: [], risks: [] },
    });
    expect(parsed.ok).toBe(false);
  });
});

describe("the tracker read is paid only when the served set includes the ticket", () => {
  const runtimeWith = (ticket?: ContextCommandRuntime["ticket"]): ContextCommandRuntime => ({
    read: (ref) => ({
      ok: true,
      ref,
      folder: "folder",
      file: "file",
      text: "",
      document: makeDocument(basePhase()),
    }),
    nowIso: () => "2026-12-07T00:00:00.000Z",
    ...(ticket === undefined ? {} : { ticket }),
  });

  const invoke = async (
    runtime: ContextCommandRuntime,
    flags: Readonly<Record<string, string>>,
    positionals: readonly string[],
  ): Promise<Record<string, unknown>> => {
    const definition = createContextCommandDefinition(runtime);
    return (await Promise.resolve(
      definition.handler({ command: "context", flags, argv: [], positionals } as never),
    )) as Record<string, unknown>;
  };

  const refusal = (): never => {
    throw new Error("the ticket port must not be read for a non-ticket section");
  };

  test("a goal fetch answers with a throwing ticket port", async () => {
    const result = await invoke(runtimeWith(refusal), { "--section": "goal", "--role": "coder" }, [
      "get",
      "GH-436",
    ]);
    expect(result.error).toBeUndefined();
    expect((result.data as Record<string, unknown>).section).toBe("goal");
  });

  test("a flags fetch answers with a throwing ticket port", async () => {
    const result = await invoke(
      runtimeWith(refusal),
      { "--section": "flags", "--role": "pre-code-reader" },
      ["get", "GH-436"],
    );
    expect(result.error).toBeUndefined();
    expect((result.data as Record<string, unknown>).section).toBe("flags");
  });

  test("a runner bundle omits the ticket and reads none", async () => {
    const result = await invoke(runtimeWith(refusal), { "--for": "runner" }, ["bundle", "GH-436"]);
    expect(result.error).toBeUndefined();
    const bundle = (result.data as Record<string, unknown>).bundle as {
      sections: readonly string[];
    };
    expect(bundle.sections).not.toContain("ticket");
  });

  test("the ticket section still reads the tracker when it is asked for", async () => {
    const result = await invoke(
      runtimeWith(() => ({ title: "GH-436: the change", body: "a card", checks: [] })),
      { "--section": "ticket", "--role": "reviewer" },
      ["get", "GH-436"],
    );
    expect(result.error).toBeUndefined();
    expect((result.data as Record<string, unknown>).value).toMatchObject({
      title: "GH-436: the change",
    });
  });
});

describe("GH-469 live probe: the shipped prompt path serves the pm dispatch-order note", () => {
  const DISPATCH_NOTE = {
    name: "dispatch-order",
    text: "Dispatch the declared acceptance-author phase before any coder phase (segmented dispatch order).",
    readBy: ["pm"],
  };

  const documentWithDispatchNote = (): ContractDocument => ({
    ...makeDocument(basePhase()),
    notes: [DISPATCH_NOTE],
  });

  const probeRuntime = (): ContextCommandRuntime => {
    const document = documentWithDispatchNote();
    return {
      read: (ref) => ({
        ok: true,
        ref,
        folder: "folder",
        file: "file",
        text: "",
        document,
      }),
      nowIso: () => "2026-12-07T00:00:00.000Z",
    };
  };

  const invoke = async (
    runtime: ContextCommandRuntime,
    flags: Readonly<Record<string, string>>,
    positionals: readonly string[],
  ): Promise<Record<string, unknown>> => {
    const definition = createContextCommandDefinition(runtime);
    return (await Promise.resolve(
      definition.handler({ command: "context", flags, argv: [], positionals } as never),
    )) as Record<string, unknown>;
  };

  test("the shipped pm bundle includes the notes section carrying the pm-addressed dispatch-order note", async () => {
    const runtime = probeRuntime();
    const bundled = await invoke(runtime, { "--for": "pm" }, ["bundle", "GH-436"]);
    expect(bundled.error).toBeUndefined();
    const bundle = (bundled.data as Record<string, unknown>).bundle as {
      sections: readonly string[];
      missing: readonly { section: string }[];
    };
    expect(bundle.sections).toContain("notes");
    expect(bundle.missing.map((item) => item.section)).not.toContain("notes");

    const fetched = await invoke(runtime, { "--section": "notes", "--role": "pm" }, [
      "get",
      "GH-436",
    ]);
    expect(fetched.error).toBeUndefined();
    expect((fetched.data as Record<string, unknown>).value).toEqual([DISPATCH_NOTE]);
  });

  test("the shipped pm.md step 6 text directs reading the served notes and dispatching the acceptance-author phase before any coder phase", () => {
    const pm = readFileSync(join(process.cwd(), ".opencode/agents/pm.md"), "utf8");
    const start = pm.indexOf('<step id="6">');
    const end = pm.indexOf("</step>", start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const step6 = pm.slice(start, end);
    expect(step6).toContain("read the notes its bundle serves");
    expect(step6).toContain("jaiship context bundle <workItemRef> --for pm");
    expect(step6).toContain("dispatch-order note");
    expect(step6).toContain(
      "dispatch the declared acceptance-author phase to `@acceptance-author`",
    );
    expect(step6).toContain("wait for its report before any coder phase");
  });

  test("the shipped acceptance-author.md directs committing the declared acceptance suite with commit --from-phase first and then recording each declared step with step done --role acceptance-author", () => {
    const author = readFileSync(
      join(process.cwd(), ".opencode/agents/acceptance-author.md"),
      "utf8",
    );
    expect(author).toContain("declared acceptance suite");
    expect(author).toContain("`acceptance-author` identity");
    expect(author).toContain("JAISHIP_AGENT_IDENTITY=acceptance-author");
    expect(author).toContain("`jaiship commit <workItemRef> --from-phase <acceptance phase>`");
    expect(author).toContain(
      "`jaiship step done <workItemRef> <PH-nn-Snn> --role acceptance-author`",
    );
    const commitAt = author.indexOf("jaiship commit <workItemRef> --from-phase <acceptance phase>");
    const stepDoneAt = author.indexOf(
      "jaiship step done <workItemRef> <PH-nn-Snn> --role acceptance-author",
    );
    expect(commitAt).toBeGreaterThan(-1);
    expect(stepDoneAt).toBeGreaterThan(commitAt);
    expect(author).toContain("commit before `step done`");
    expect(author).toContain("before any coder phase");
  });
});
