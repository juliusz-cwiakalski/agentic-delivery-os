/**
 * TC-CLI-003 — `contract revise` records a reason and supersedes without
 * renumbering (AC-F2-3, AC-G1-6, DM-1, DM-3).
 */
import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { commitTypeForPhase, derivePhaseCommitMessage } from "@delivery-os/core";
import { COMMIT_MAX_SUBJECT_CHARS } from "@delivery-os/core/contracts";
import {
  CHANGE_REF,
  createHarness,
  type Harness,
  invoke,
  storedContract,
  writeForm,
} from "../fixtures/contract/write/harness";

const WITH_DECISION = [
  'schemaVersion: "change.contract.v1"',
  `changeRef: "${CHANGE_REF}"`,
  "revision: 3",
  'generatedBy: "contract set@0.1.0"',
  'title: "the probe change"',
  'kind: "feature"',
  "goal:",
  '  statement: "the probe change"',
  "  docs: none",
  "  scope:",
  '    in: ["the probe"]',
  "  nonGoals: []",
  "criteria:",
  '  - {id: "AC-01", type: "example", statement: "the first criterion"}',
  "facts: []",
  "decisions:",
  "  taken:",
  '    - {id: "DEC-01", question: "which path?", choice: "the short one",',
  '       why: "it is shorter", consequences: ["less code"], status: "accepted"}',
  "  openQuestions: []",
  "proofs: {obligations: [], tests: []}",
  "work:",
  "  phases:",
  '    - {id: "PH-01", title: "Deliver the probe", goal: "it lands", criteria: ["AC-01"],',
  '       paths: ["packages/core/src/index.ts"], dependsOn: [], verify: [], steps: [],',
  "       handover: {required: false, nextInputs: []}}",
  "flags: {active: [], removed: [], risks: []}",
  "",
].join("\n");

let harness: Harness | undefined;
afterEach(() => {
  harness?.dispose();
  harness = undefined;
});

describe("TC-CLI-003 contract revise records a reason and supersedes without renumbering", () => {
  test("contract revise records a reason and supersedes without renumbering", async () => {
    const target = createHarness({ contract: WITH_DECISION });
    harness = target;
    const form = writeForm(
      target,
      "revise.yaml",
      `{section: "decisions", supersedes: "DEC-01", item:
  {question: "which path?", choice: "the long one", why: "it lasts",
   consequences: ["more code"], status: "accepted"}}
`,
    );

    const revised = await invoke(
      target,
      [
        "revise",
        CHANGE_REF,
        "--reason",
        "tighten the predicate",
        "--finding",
        "RFIND-04",
        "--from-file",
        form,
      ],
      {
        "--reason": "tighten the predicate",
        "--finding": "RFIND-04",
        "--from-file": form,
        "--role": "contract-author",
      },
    );
    expect(revised.arm).toBe("contract");
    expect(revised.revision).toBe(4);
    expect(revised.allocations).toEqual([{ prefix: "DEC", id: "DEC-02" }]);

    const document = storedContract(target);
    expect(document.decisions.taken.map((decision) => decision.id)).toEqual(["DEC-01", "DEC-02"]);
    expect(document.decisions.taken[0]?.status).toBe("superseded");
    expect(document.decisions.taken[1]?.choice).toBe("the long one");
    const event = target.events().find((entry) => entry.kind === "contract.written");
    expect(String(event?.payload.reason)).toContain("tighten the predicate");
    expect(String(event?.payload.reason)).toContain("RFIND-04");

    // A revise without --reason is refused before any write.
    const hashBefore = target.treeHash();
    const refused = await invoke(target, ["revise", CHANGE_REF, "--from-file", form], {
      "--from-file": form,
      "--role": "contract-author",
    });
    expect((refused.error as { code?: string } | undefined)?.code).toBe("fallback.invocation");
    expect(target.treeHash()).toBe(hashBefore);
    expect(target.commits).toHaveLength(1);
  });

  test("a replayed revise returns no allocation (R-1)", async () => {
    const target = createHarness({ contract: WITH_DECISION });
    harness = target;
    const form = writeForm(
      target,
      "revise-update.yaml",
      '{section: "criteria", item: {type: "example", statement: "the first criterion, revised"}}\n',
    );
    const flags = {
      "--reason": "tighten the first criterion",
      "--from-file": form,
      "--role": "contract-author",
      "--id": "AC-01",
    };
    const argv = [
      "revise",
      CHANGE_REF,
      "--reason",
      "tighten the first criterion",
      "--from-file",
      form,
    ] as const;
    // The first run updates AC-01 in place and mints nothing.
    const first = await invoke(target, argv, flags);
    expect(first.arm).toBe("contract");
    expect(first.replayed).toBe(false);
    expect(first.allocations).toEqual([]);
    const revision = first.revision;
    const events = target.events().filter((event) => event.kind === "contract.written").length;

    // The same command replays: no allocation, one revision and one event.
    const replay = await invoke(target, argv, flags);
    expect(replay.replayed).toBe(true);
    expect(replay.allocations).toEqual([]);
    expect(replay.revision).toBe(revision);
    expect(target.events().filter((event) => event.kind === "contract.written")).toHaveLength(
      events,
    );
    expect(storedContract(target).criteria[0]?.statement).toBe("the first criterion, revised");
  });
});

describe("TC-CLI-003 write-time phase title grammar and subject bound (TC-04)", () => {
  const titlePatch = (title: string): string =>
    [
      "section: work",
      "item:",
      '  id: "PH-01"',
      `  title: ${JSON.stringify(title)}`,
      '  goal: "the probe lands"',
      '  criteria: ["AC-01"]',
      '  paths: ["packages/core/src/index.ts"]',
      "  dependsOn: []",
      "  verify: []",
      "  steps: []",
      "  handover: {required: false, nextInputs: []}",
      "",
    ].join("\n");

  test("a noun-phrase title and an over-bound verb title are refused while a valid 57-code-unit title lands", async () => {
    const target = createHarness({ contract: WITH_DECISION });
    harness = target;
    const fileHash = target.hash(`${target.folder}/chg-GH-901-contract.yaml`);
    const treeHash = target.treeHash();
    const eventCount = target.events().length;
    const commits = target.commits.length;

    const nounTitle = "Database migration and index cleanup";
    const nounForm = writeForm(target, "noun-title.yaml", titlePatch(nounTitle));
    const noun = await invoke(
      target,
      ["revise", CHANGE_REF, "--reason", "rename the phase", "--from-file", nounForm],
      {
        "--reason": "rename the phase",
        "--from-file": nounForm,
        "--role": "contract-author",
        "--id": "PH-01",
      },
    );
    const nounError = noun.error as { code?: string; summary?: string } | undefined;
    expect(nounError?.code).toBe("change.phase.title.invalid");
    expect(String(nounError?.summary)).toMatch(/verb|first word/u);

    const overlongTitle = `Deliver ${"x".repeat(50)}`;
    expect(overlongTitle.length).toBe(58);
    const overlongForm = writeForm(target, "overlong-title.yaml", titlePatch(overlongTitle));
    const overlong = await invoke(
      target,
      ["revise", CHANGE_REF, "--reason", "rename the phase", "--from-file", overlongForm],
      {
        "--reason": "rename the phase",
        "--from-file": overlongForm,
        "--role": "contract-author",
        "--id": "PH-01",
      },
    );
    const overlongError = overlong.error as { code?: string; summary?: string } | undefined;
    expect(overlongError?.code).toBe("change.phase.title.invalid");
    expect(String(overlongError?.summary)).toContain("58");
    expect(String(overlongError?.summary)).toContain("57");
    expect(String(overlongError?.summary)).toContain("68 - type.length");

    expect(target.hash(`${target.folder}/chg-GH-901-contract.yaml`)).toBe(fileHash);
    expect(target.treeHash()).toBe(treeHash);
    expect(target.events()).toHaveLength(eventCount);
    expect(target.commits).toHaveLength(commits);

    const validTitle = `Deliver ${"x".repeat(49)}`;
    expect(validTitle.length).toBe(57);
    const validForm = writeForm(target, "valid-title.yaml", titlePatch(validTitle));
    const valid = await invoke(
      target,
      ["revise", CHANGE_REF, "--reason", "rename the phase", "--from-file", validForm],
      {
        "--reason": "rename the phase",
        "--from-file": validForm,
        "--role": "contract-author",
        "--id": "PH-01",
      },
    );
    expect(valid.arm).toBe("contract");
    expect(storedContract(target).work.phases[0]?.title).toBe(validTitle);
    const type = commitTypeForPhase("PH-01");
    expect(type).toBe("chore");
    const derived = derivePhaseCommitMessage(
      {
        changeRef: CHANGE_REF,
        phaseId: "PH-01",
        title: validTitle,
        criteria: ["AC-01"],
        handover: { done: [], deviations: [] },
      },
      type,
    );
    expect(derived.ok).toBe(true);
    if (derived.ok) {
      expect(derived.message.subject.length).toBeLessThanOrEqual(COMMIT_MAX_SUBJECT_CHARS);
    }
  });
});

describe("TC-CLI-003 a revise that appends a step after a dropped one allocates above history (Q-1)", () => {
  test("a revise of a phase allocates the next step group over the whole history", async () => {
    const target = createHarness();
    harness = target;

    // 1. The first write stores PH-01 with two tool-minted steps.
    const firstForm = writeForm(
      target,
      "q1-first.yaml",
      [
        'title: "the revise probe"',
        'kind: "feature"',
        'changeType: "feat"',
        "deliveryRequest:",
        '  title: "feat(GH-901): the revise probe"',
        '  description: "The revise probe lands with one declared delivery request."',
        'goal: {statement: "the revise probe", docs: none, scope: {in: ["the probe"]}, nonGoals: []}',
        "criteria:",
        '  - {type: "example", statement: "the criterion"}',
        "facts: []",
        "decisions: {taken: [], openQuestions: []}",
        "proofs: {obligations: [], tests: []}",
        "work:",
        "  phases:",
        '    - {id: "PH-01", title: "Deliver the probe", goal: "the probe lands",',
        '       criteria: ["AC-01"], paths: ["packages/core/src/index.ts"], dependsOn: [], verify: [],',
        '       steps: [{action: "the first action", verify: []}, {action: "the SECOND action, first content", verify: []}],',
        "       handover: {required: false, nextInputs: []}}",
        "",
      ].join("\n"),
    );
    const first = await invoke(target, ["set", CHANGE_REF, "--from-file", firstForm], {
      "--from-file": firstForm,
      "--role": "contract-author",
    });
    expect(first.arm).toBe("contract");
    expect(storedContract(target).work.phases[0]?.steps.map((step) => step.id)).toEqual([
      "PH-01-S01",
      "PH-01-S02",
    ]);

    // 2. A set storing S01 alone drops S02.
    const dropForm = writeForm(
      target,
      "q1-drop.yaml",
      [
        "work:",
        "  phases:",
        '    - {id: "PH-01", title: "Deliver the probe", goal: "the probe lands",',
        '       criteria: ["AC-01"], paths: ["packages/core/src/index.ts"], dependsOn: [], verify: [],',
        '       steps: [{id: "PH-01-S01", action: "the first action", verify: []}],',
        "       handover: {required: false, nextInputs: []}}",
        "",
      ].join("\n"),
    );
    await invoke(target, ["set", CHANGE_REF, "--section", "work", "--from-file", dropForm], {
      "--section": "work",
      "--from-file": dropForm,
      "--role": "contract-author",
    });
    expect(storedContract(target).work.phases[0]?.steps.map((step) => step.id)).toEqual([
      "PH-01-S01",
    ]);

    // 3. A revise of PH-01 appends an id-less step: S03, never the dropped S02.
    const reviseForm = writeForm(
      target,
      "q1-revise.yaml",
      [
        "section: work",
        "item:",
        "  id: PH-01",
        "  title: Deliver the probe",
        "  goal: the probe lands",
        "  criteria: [AC-01]",
        "  paths: [packages/core/src/index.ts]",
        "  dependsOn: []",
        "  verify: []",
        "  steps:",
        '    - {id: "PH-01-S01", action: "the first action", verify: []}',
        '    - {action: "a NEW action, never stored before", verify: []}',
        "  handover: {required: false, nextInputs: []}",
        "",
      ].join("\n"),
    );
    const revised = await invoke(
      target,
      ["revise", CHANGE_REF, "--reason", "append a step", "--from-file", reviseForm],
      {
        "--reason": "append a step",
        "--from-file": reviseForm,
        "--role": "contract-author",
        "--id": "PH-01",
      },
    );
    expect(revised.arm).toBe("contract");
    expect(revised.allocations).toContainEqual({ prefix: "PH", id: "PH-01-S03" });
    expect(storedContract(target).work.phases[0]?.steps.map((step) => step.id)).toEqual([
      "PH-01-S01",
      "PH-01-S03",
    ]);
  });
});

/** One full-document set form with the given step rows under PH-01. */
const documentWithSteps = (steps: readonly string[]): string =>
  [
    'title: "the revise probe"',
    'kind: "feature"',
    'changeType: "feat"',
    "deliveryRequest:",
    '  title: "feat(GH-901): the revise probe"',
    '  description: "The revise probe lands with one declared delivery request."',
    'goal: {statement: "the probe", docs: none, scope: {in: ["the probe"]}, nonGoals: []}',
    "criteria:",
    '  - {type: "example", statement: "the criterion"}',
    "facts: []",
    "decisions: {taken: [], openQuestions: []}",
    "proofs: {obligations: [], tests: []}",
    "work:",
    '  phases: [{title: "Deliver the probe", goal: "the probe lands", criteria: ["AC-01"],',
    '    paths: ["packages/core/src/index.ts"], dependsOn: [], verify: [],',
    `    steps: [${steps.join(", ")}], handover: {required: false, nextInputs: []}}]`,
    "",
  ].join("\n");

/** One `revise --id PH-01` work form naming exactly the given step rows. */
const phasePatch = (steps: readonly string[]): string =>
  [
    "section: work",
    "item:",
    '  id: "PH-01"',
    '  title: "Deliver the probe"',
    '  goal: "the probe lands"',
    '  criteria: ["AC-01"]',
    '  paths: ["packages/core/src/index.ts"]',
    "  dependsOn: []",
    "  verify: []",
    `  steps: [${steps.join(", ")}]`,
    "  handover: {required: false, nextInputs: []}",
    "",
  ].join("\n");

describe("TC-CLI-003 a revise patch of the parent phase cannot revive a dropped step identifier (S-4)", () => {
  test("a dropped step identifier named again in a revise patch is refused and lands nothing", async () => {
    const target = createHarness();
    harness = target;

    const seed = writeForm(
      target,
      "s4-revise-seed.yaml",
      documentWithSteps([
        '{action: "the first action", verify: []}',
        '{action: "the SECOND action, first content", verify: []}',
      ]),
    );
    const first = await invoke(target, ["set", CHANGE_REF, "--from-file", seed], {
      "--from-file": seed,
      "--role": "contract-author",
    });
    expect(first.arm).toBe("contract");
    expect(storedContract(target).work.phases[0]?.steps.map((step) => step.id)).toEqual([
      "PH-01-S01",
      "PH-01-S02",
    ]);

    const drop = writeForm(
      target,
      "s4-revise-drop.yaml",
      phasePatch(['{id: "PH-01-S01", action: "the first action", verify: []}']),
    );
    const dropped = await invoke(
      target,
      ["revise", CHANGE_REF, "--reason", "drop the second step", "--from-file", drop],
      {
        "--reason": "drop the second step",
        "--from-file": drop,
        "--id": "PH-01",
        "--role": "contract-author",
      },
    );
    expect(dropped.arm).toBe("contract");
    expect(storedContract(target).work.phases[0]?.steps.map((step) => step.id)).toEqual([
      "PH-01-S01",
    ]);

    const before = target.treeHash();
    const revive = writeForm(
      target,
      "s4-revise-revive.yaml",
      phasePatch([
        '{id: "PH-01-S01", action: "the first action", verify: []}',
        '{id: "PH-01-S02", action: "NEW content under a dropped step id", verify: []}',
      ]),
    );
    const refused = await invoke(
      target,
      ["revise", CHANGE_REF, "--reason", "revive the dropped step", "--from-file", revive],
      {
        "--reason": "revive the dropped step",
        "--from-file": revive,
        "--id": "PH-01",
        "--role": "contract-author",
      },
    );
    const error = refused.error as
      | { readonly code?: unknown; readonly summary?: unknown }
      | undefined;
    expect(error?.code).toBe("change.ref.unresolved");
    expect(String(error?.summary)).toContain("historic but no longer stored");
    expect(target.treeHash()).toBe(before);
    expect(storedContract(target).work.phases[0]?.steps.map((step) => step.id)).toEqual([
      "PH-01-S01",
    ]);
  });
});

describe("TC-06 contract-author definitions name the multi-section sections revise form", () => {
  const DEFINITIONS = [
    ".opencode/agents/contract-author.md",
    ".ados-claude/agents/contract-author.md",
  ] as const;
  const normalize = (text: string): string => text.replace(/\s+/gu, " ").trim();
  const between = (text: string, start: string, end: string): string => {
    const from = text.indexOf(start);
    if (from < 0) throw new Error(`missing start marker ${start}`);
    const rest = text.slice(from + start.length);
    const to = rest.indexOf(end);
    if (to < 0) throw new Error(`missing end marker ${end}`);
    return rest.slice(0, to);
  };

  for (const definition of DEFINITIONS) {
    test(`${definition} names the multi-section sections revise form in each carrier`, () => {
      const text = readFileSync(join(process.cwd(), definition), "utf8");
      expect(normalize(text)).not.toContain("where the grammar permits");

      const disposition = normalize(
        between(text, "<finding_disposition>", "</finding_disposition>"),
      );
      expect(disposition).toContain("`jaiship contract revise`");
      expect(disposition).toContain("multi-section `sections`");
      expect(disposition).toContain("one revision");

      const processLines = between(text, "<process>", "</process>").split("\n");
      const stepEight = processLines.find((line) => line.trimStart().startsWith("8. "));
      expect(stepEight ?? "").not.toBe("");
      const normalizedStepEight = normalize(stepEight ?? "");
      expect(normalizedStepEight).toContain("`jaiship contract revise`");
      expect(normalizedStepEight).toContain("multi-section `sections`");

      const notesLines = between(text, "<notes>", "</notes>").split("\n");
      const reviseBullet = notesLines.find((line) => line.includes("`jaiship contract revise`"));
      expect(reviseBullet ?? "").not.toBe("");
      const normalizedBullet = normalize(reviseBullet ?? "");
      expect(normalizedBullet).toContain("`jaiship contract revise`");
      expect(normalizedBullet).toContain("multi-section `sections`");
    });
  }
});

describe("TC-CLI-003 a revise patch that carries one step identifier twice is refused (T-7)", () => {
  test("a duplicated step identifier in a revise patch is refused with the top-level duplicate message", async () => {
    const target = createHarness();
    harness = target;

    const seed = writeForm(
      target,
      "t7-revise-seed.yaml",
      documentWithSteps([
        '{action: "the first action", verify: []}',
        '{action: "the SECOND action, first content", verify: []}',
      ]),
    );
    const first = await invoke(target, ["set", CHANGE_REF, "--from-file", seed], {
      "--from-file": seed,
      "--role": "contract-author",
    });
    expect(first.arm).toBe("contract");
    expect(storedContract(target).work.phases[0]?.steps.map((step) => step.id)).toEqual([
      "PH-01-S01",
      "PH-01-S02",
    ]);

    const before = target.treeHash();
    const duplicated = writeForm(
      target,
      "t7-revise-duplicate.yaml",
      phasePatch([
        '{id: "PH-01-S01", action: "the first action", verify: []}',
        '{id: "PH-01-S01", action: "the SAME identifier, second content", verify: []}',
      ]),
    );
    const refused = await invoke(
      target,
      ["revise", CHANGE_REF, "--reason", "duplicate a step id", "--from-file", duplicated],
      {
        "--reason": "duplicate a step id",
        "--from-file": duplicated,
        "--id": "PH-01",
        "--role": "contract-author",
      },
    );
    const error = refused.error as
      | { readonly code?: unknown; readonly summary?: unknown }
      | undefined;
    expect(error?.code).toBe("change.id.duplicate");
    expect(String(error?.summary)).toContain("PH-01-S01 is stored more than once");
    expect(target.treeHash()).toBe(before);
    expect(storedContract(target).work.phases[0]?.steps.map((step) => step.id)).toEqual([
      "PH-01-S01",
      "PH-01-S02",
    ]);
  });
});
