/**
 * TC-CLI-001 — `contract set` writes the author sections or prints the form
 * (AC-F2-1, AC-G1-6, DEC-3, DEC-8).
 */
import { afterEach, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { CONTRACT_MAX_BYTES } from "@delivery-os/core/contracts";
import {
  CHANGE_REF,
  CONTRACT_V1,
  createHarness,
  type Harness,
  invoke,
  storedContract,
  write,
  writeForm,
  yaml,
} from "../fixtures/contract/write/harness";

/** One full-document set form carrying the given criteria and step rows. */
const documentForm = (criteriaRows: readonly string[], stepRows: readonly string[]): string =>
  [
    'title: "the drop-then-add probe"',
    'kind: "feature"',
    'changeType: "feat"',
    "deliveryRequest:",
    '  title: "feat(GH-901): the probe change"',
    '  description: "The probe change lands with one declared delivery request."',
    'goal: {statement: "the probe", docs: none, scope: {in: ["the probe"]}, nonGoals: []}',
    "criteria:",
    ...criteriaRows.map((row) => `  - ${row}`),
    "facts: []",
    "decisions: {taken: [], openQuestions: []}",
    "proofs: {obligations: [], tests: []}",
    "work:",
    "  phases:",
    '    - {id: "PH-01", title: "Deliver the probe", goal: "the probe lands",',
    '       criteria: ["AC-01"], paths: ["packages/core/src/index.ts"], dependsOn: [], verify: [],',
    `       steps: [${stepRows.join(", ")}],`,
    "       handover: {required: false, nextInputs: []}}",
    "",
  ].join("\n");

let harness: Harness | undefined;
afterEach(() => {
  harness?.dispose();
  harness = undefined;
});

describe("TC-CLI-001 contract set with a file writes the author sections and without a file prints the form", () => {
  test("contract set with a file writes the author sections and without a file prints the form", async () => {
    const target = createHarness();
    harness = target;

    const form = await invoke(target, ["set", CHANGE_REF], {});
    expect(form.arm).toBe("contract-form");
    const text = String(form.text ?? "");
    expect(text).toContain("changeRef");
    expect(text).toContain("base revision 0");
    // No allocated identifier: no AC-, PROOF-, VFACT-, PH- or RSK- value.
    expect(text).not.toMatch(/\b(?:AC|PROOF|VFACT|PH|RSK)-[0-9]{2}/u);
    // The form lands under the local scratch root and writes no contract.
    expect(String(form.path)).toContain(".ai/local");
    expect(String(form.path)).not.toContain(target.folder);
    expect(target.readContractFile()).toBeUndefined();
    expect(target.commits).toHaveLength(0);

    const formFile = writeForm(target, "set.yaml", CONTRACT_V1);
    const written = await invoke(target, ["set", CHANGE_REF, "--from-file", formFile], {
      "--from-file": formFile,
      "--role": "contract-author",
    });
    expect(written.arm).toBe("contract");
    expect(written.revision).toBe(1);
    // The form carries the author's six sections; `flags` is never written by
    // `set` and changes only through `contract classify` (F-7).
    expect(written.sections).toEqual(["goal", "criteria", "facts", "decisions", "proofs", "work"]);
    expect(String(written.nextCommand)).toContain("contract");
    expect(target.readContractFile()).toContain('title: "the probe change"');
    expect(existsSync(join(target.root, target.folder))).toBe(true);
    expect(target.commits).toHaveLength(1);
  });

  test("the printed form carries the base revision and the tool's docs proposals", async () => {
    // The stored contract declares one current-truth document, so the preflight
    // proposes it as a `docs:` candidate (DEC-14) and the form carries it.
    const stored = CONTRACT_V1.replace(
      'paths: ["packages/core/src/index.ts"]',
      'paths: ["packages/core/src/index.ts", {path: "doc/spec/features/feature-probe.md", access: "read"}]',
    );
    const target = createHarness({ contract: stored });
    harness = target;

    const form = await invoke(target, ["set", CHANGE_REF], {});
    expect(form.arm).toBe("contract-form");
    // The base revision is the revision the form was generated from.
    expect(form.revision).toBe(1);
    expect(form.proposals).toEqual(["doc/spec/features/feature-probe.md"]);
    const text = String(form.text ?? "");
    expect(text).toContain("base revision 1");
    expect(text).toContain(
      "# docs proposals from the preflight (DEC-14), the author writes the value: doc/spec/features/feature-probe.md",
    );
    // The form is filled in the local scratch root, never in the change folder.
    expect(String(form.path)).toContain(".ai/local");
    expect(String(form.path)).not.toContain(target.folder);
    expect(existsSync(join(target.root, target.folder, "chg-GH-901-contract.yaml"))).toBe(true);
    expect(target.readContractFile()).toBe(stored);
    expect(target.commits).toHaveLength(0);
  });

  test("set allocates id-less items, substitutes the alias, mints the step and never writes flags (F-7, F-8, F-15)", async () => {
    const target = createHarness();
    harness = target;
    const form = writeForm(
      target,
      "allocated-set.yaml",
      [
        'title: "the allocated set"',
        'kind: "feature"',
        'changeType: "feat"',
        "deliveryRequest:",
        '  title: "feat(GH-901): the allocated set"',
        '  description: "The allocated set lands with one declared delivery request."',
        'goal: {statement: "the allocated set", docs: none, scope: {in: ["the probe"]}, nonGoals: []}',
        "criteria:",
        '  - {alias: "c1", type: "example", statement: "the criterion the phase cites"}',
        "facts: []",
        "decisions: {taken: [], openQuestions: []}",
        "proofs: {obligations: [], tests: []}",
        "work:",
        "  phases:",
        '    - {title: "Deliver the probe", goal: "the probe lands",',
        '       criteria: ["c1"], paths: ["packages/core/src/index.ts"], dependsOn: [],',
        '       verify: [], steps: [{action: "write the probe", verify: []}],',
        "       handover: {required: false, nextInputs: []}}",
        'flags: {active: ["security"], removed: [], risks: []}',
        "",
      ].join("\n"),
    );

    const written = await invoke(target, ["set", CHANGE_REF, "--from-file", form], {
      "--from-file": form,
      "--role": "contract-author",
    });
    expect(written.arm).toBe("contract");
    // F-8: the tool minted both identifiers; F-15: the alias and the step.
    const ids = (written.allocations as readonly { readonly id: string }[]).map(
      (allocation) => allocation.id,
    );
    expect(ids).toEqual(["AC-01", "PH-01", "PH-01-S01"]);
    expect(written.aliases).toEqual({ c1: "AC-01" });
    // F-7: `set` never writes the flags section.
    expect(written.sections).not.toContain("flags");

    const document = storedContract(target);
    expect(document.criteria[0]?.id).toBe("AC-01");
    expect(document.work.phases[0]?.id).toBe("PH-01");
    expect(document.work.phases[0]?.criteria).toEqual(["AC-01"]);
    expect(document.work.phases[0]?.steps[0]?.id).toBe("PH-01-S01");
    expect(document.flags.active).toEqual([]);
    const bytes = target.readContractFile() ?? "";
    expect(bytes).not.toContain("alias");
    expect(bytes).not.toContain("c1");
    expect(bytes).toContain("active: []");
  });

  test("a reordering set mints a new identifier and renumbers nothing stored (N-8)", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const reordered = writeForm(
      target,
      "reordered-set.yaml",
      [
        'title: "the reordered set"',
        'kind: "feature"',
        'changeType: "feat"',
        "deliveryRequest:",
        '  title: "feat(GH-901): the reordered set"',
        '  description: "The reordered set lands with one declared delivery request."',
        'goal: {statement: "the reordered set", docs: none, scope: {in: ["the probe"]}, nonGoals: []}',
        "criteria:",
        '  - {type: "example", statement: "the new criterion placed first"}',
        '  - {id: "AC-01", type: "example", statement: "the first criterion"}',
        '  - {id: "AC-02", type: "example", statement: "the second criterion"}',
        "facts: []",
        "decisions: {taken: [], openQuestions: []}",
        "proofs: {obligations: [], tests: []}",
        "work:",
        "  phases:",
        '    - {id: "PH-01", title: "Deliver the probe", goal: "the probe lands", criteria: ["AC-01"],',
        '       paths: ["packages/core/src/index.ts"], dependsOn: [], verify: [], steps: [],',
        "       handover: {required: false, nextInputs: []}}",
        "",
      ].join("\n"),
    );
    const written = await invoke(target, ["set", CHANGE_REF, "--from-file", reordered], {
      "--from-file": reordered,
      "--role": "contract-author",
    });
    expect(written.arm).toBe("contract");
    const document = storedContract(target);
    expect(document.criteria.map((criterion) => [criterion.id, criterion.statement])).toEqual([
      ["AC-03", "the new criterion placed first"],
      ["AC-01", "the first criterion"],
      ["AC-02", "the second criterion"],
    ]);
  });

  test("a milestone move does not refuse the write that carries the new milestone (N-7)", async () => {
    const target = createHarness();
    harness = target;
    const runtime = target.runtime as {
      milestone?: { readonly required: boolean; readonly expected?: string };
    };
    runtime.milestone = { required: true, expected: "M4: test milestone" };
    const formM4 = writeForm(
      target,
      "milestone-m4.yaml",
      CONTRACT_V1.replace('kind: "feature"', 'kind: "feature"\nmilestone: "M4: test milestone"'),
    );
    const first = await invoke(target, ["set", CHANGE_REF, "--from-file", formM4], {
      "--from-file": formM4,
      "--role": "contract-author",
    });
    expect(first.arm).toBe("contract");

    // The tracker milestone moves; the stored document still declares M4.
    runtime.milestone = { required: true, expected: "M5: the moved milestone" };
    const formM5 = writeForm(
      target,
      "milestone-m5.yaml",
      CONTRACT_V1.replace(
        'kind: "feature"',
        'kind: "feature"\nmilestone: "M5: the moved milestone"',
      ),
    );
    const moved = await invoke(target, ["set", CHANGE_REF, "--from-file", formM5], {
      "--from-file": formM5,
      "--role": "contract-author",
    });
    expect(moved.arm).toBe("contract");
    expect(storedContract(target).milestone).toBe("M5: the moved milestone");
  });

  test("set --section projects the named section out of a document-shaped form and binds it into the key (F-12)", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const form = writeForm(target, "six-section.yaml", CONTRACT_V1);
    const sectioned = await invoke(target, ["set", CHANGE_REF, "--from-file", form], {
      "--from-file": form,
      "--role": "acceptance-author",
      "--section": "criteria",
    });
    expect(sectioned.arm).toBe("contract");
    expect(sectioned.sections).toEqual(["criteria"]);
    const document = storedContract(target);
    // Only criteria landed; the other sections keep the stored values.
    expect(document.criteria.map((criterion) => criterion.statement)).toEqual([
      "the first criterion",
      "the second criterion",
    ]);
    expect(document.goal.statement).toBe("the probe change");

    // The same sectioned command replays.
    const replay = await invoke(target, ["set", CHANGE_REF, "--from-file", form], {
      "--from-file": form,
      "--role": "acceptance-author",
      "--section": "criteria",
    });
    expect(replay.replayed).toBe(true);

    // The whole-document command is not the sectioned command's replay.
    const whole = await invoke(target, ["set", CHANGE_REF, "--from-file", form], {
      "--from-file": form,
      "--role": "contract-author",
    });
    expect(whole.replayed).toBe(false);
    expect(Number(whole.revision)).toBeGreaterThan(Number(sectioned.revision));
    expect(whole.sections).toEqual(["goal", "criteria", "facts", "decisions", "proofs", "work"]);
  });

  test("set refuses a duplicate explicit identifier (F-8)", async () => {
    const target = createHarness();
    harness = target;
    const form = writeForm(
      target,
      "duplicate-set.yaml",
      [
        'title: "the duplicate set"',
        'kind: "feature"',
        'changeType: "feat"',
        "deliveryRequest:",
        '  title: "feat(GH-901): the duplicate set"',
        '  description: "The duplicate set lands with one declared delivery request."',
        'goal: {statement: "the duplicate set", docs: none, scope: {in: ["the probe"]}, nonGoals: []}',
        "criteria:",
        '  - {id: "AC-01", type: "example", statement: "one"}',
        '  - {id: "AC-01", type: "example", statement: "the duplicate"}',
        "facts: []",
        "decisions: {taken: [], openQuestions: []}",
        "proofs: {obligations: [], tests: []}",
        "work:",
        '  phases: [{id: "PH-01", title: "Deliver the probe", goal: "g", criteria: ["AC-01"],',
        '    paths: ["packages/core/src/index.ts"], dependsOn: [], verify: [], steps: [],',
        "    handover: {required: false, nextInputs: []}}]",
        "",
      ].join("\n"),
    );
    const refused = await invoke(target, ["set", CHANGE_REF, "--from-file", form], {
      "--from-file": form,
      "--role": "contract-author",
    });
    expect((refused.error as { code?: string } | undefined)?.code).toBe("change.id.duplicate");
    expect(target.readContractFile()).toBeUndefined();
    expect(target.commits).toHaveLength(0);
  });

  test("an identifier an earlier revision stored is never re-minted after a set drops it (N-8)", async () => {
    // Start with AC-01 alone, then mint AC-02 and AC-03 through the tool so the
    // history carries them.
    const onlyFirst = CONTRACT_V1.replace(
      '  - {id: "AC-02", type: "example", statement: "the second criterion"}\n',
      "",
    );
    const target = createHarness({ contract: onlyFirst });
    harness = target;
    const minted = writeForm(
      target,
      "mint-two.yaml",
      `{items: [
  {type: "example", statement: "a second criterion"},
  {type: "example", statement: "a third criterion"}
]}
`,
    );
    const added = await invoke(
      target,
      ["add", CHANGE_REF, "--section", "criteria", "--from-file", minted],
      { "--section": "criteria", "--from-file": minted, "--role": "contract-author" },
    );
    expect(added.allocations).toEqual([
      { prefix: "AC", id: "AC-02" },
      { prefix: "AC", id: "AC-03" },
    ]);

    // The set stores AC-01 alone and drops both minted identifiers.
    const dropped = writeForm(
      target,
      "drop-two.yaml",
      [
        'title: "the drop"',
        'kind: "feature"',
        'changeType: "feat"',
        "deliveryRequest:",
        '  title: "feat(GH-901): the drop"',
        '  description: "The drop lands with one declared delivery request."',
        'goal: {statement: "the drop", docs: none, scope: {in: ["the probe"]}, nonGoals: []}',
        "criteria:",
        '  - {id: "AC-01", type: "example", statement: "the first criterion"}',
        "facts: []",
        "decisions: {taken: [], openQuestions: []}",
        "proofs: {obligations: [], tests: []}",
        "work:",
        "  phases:",
        '    - {id: "PH-01", title: "Deliver the probe", goal: "the probe lands", criteria: ["AC-01"],',
        '       paths: ["packages/core/src/index.ts"], dependsOn: [], verify: [], steps: [],',
        "       handover: {required: false, nextInputs: []}}",
        "",
      ].join("\n"),
    );
    const set = await invoke(target, ["set", CHANGE_REF, "--from-file", dropped], {
      "--from-file": dropped,
      "--role": "contract-author",
    });
    expect(set.arm).toBe("contract");
    expect(storedContract(target).criteria.map((criterion) => criterion.id)).toEqual(["AC-01"]);

    // The new content is minted above the whole history: AC-04, never AC-02.
    const fresh = writeForm(
      target,
      "new-after-drop.yaml",
      '{item: {type: "example", statement: "NEW content after AC-02 and AC-03 were dropped"}}\n',
    );
    const created = await invoke(
      target,
      ["add", CHANGE_REF, "--section", "criteria", "--from-file", fresh],
      { "--section": "criteria", "--from-file": fresh, "--role": "contract-author" },
    );
    expect(created.allocations).toEqual([{ prefix: "AC", id: "AC-04" }]);
    expect(storedContract(target).criteria.map((criterion) => criterion.statement)).toEqual([
      "the first criterion",
      "NEW content after AC-02 and AC-03 were dropped",
    ]);
    const ids = await invoke(target, ["ids", CHANGE_REF], {});
    const rows = ids.identifiers as readonly {
      readonly id: string;
      readonly revision: number;
    }[];
    // The minting revision follows the content that now carries AC-04.
    expect(rows.find((row) => row.id === "AC-04")?.revision).toBe(4);
  });

  test("a step a set dropped is never re-minted for other content (Q-1)", async () => {
    const target = createHarness();
    harness = target;

    // 1. The first write stores PH-01 with two tool-minted steps.
    const firstForm = writeForm(
      target,
      "q1-first.yaml",
      documentForm(
        ['{type: "example", statement: "the criterion"}'],
        [
          '{action: "the first action", verify: []}',
          '{action: "the SECOND action, first content", verify: []}',
        ],
      ),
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
    const dropped = await invoke(
      target,
      ["set", CHANGE_REF, "--section", "work", "--from-file", dropForm],
      { "--section": "work", "--from-file": dropForm, "--role": "contract-author" },
    );
    expect(dropped.arm).toBe("contract");
    expect(storedContract(target).work.phases[0]?.steps.map((step) => step.id)).toEqual([
      "PH-01-S01",
    ]);

    // 3. A later set appends an id-less step: it is allocated above the whole
    //    history (S03), never re-minted as the dropped S02.
    const addForm = writeForm(
      target,
      "q1-add.yaml",
      [
        "work:",
        "  phases:",
        '    - {id: "PH-01", title: "Deliver the probe", goal: "the probe lands",',
        '       criteria: ["AC-01"], paths: ["packages/core/src/index.ts"], dependsOn: [], verify: [],',
        '       steps: [{id: "PH-01-S01", action: "the first action", verify: []},',
        '               {action: "a NEW action, never stored before", verify: []}],',
        "       handover: {required: false, nextInputs: []}}",
        "",
      ].join("\n"),
    );
    const added = await invoke(
      target,
      ["set", CHANGE_REF, "--section", "work", "--from-file", addForm],
      { "--section": "work", "--from-file": addForm, "--role": "contract-author" },
    );
    expect(added.arm).toBe("contract");
    expect(
      (added.allocations as readonly { readonly id: string }[]).map((allocation) => allocation.id),
    ).toContain("PH-01-S03");
    expect(storedContract(target).work.phases[0]?.steps.map((step) => step.id)).toEqual([
      "PH-01-S01",
      "PH-01-S03",
    ]);
    // `contract ids` reports the true minting revision for the new step and
    // never resurrects the dropped S02.
    const ids = await invoke(target, ["ids", CHANGE_REF], {});
    const rows = ids.identifiers as readonly { readonly id: string; readonly revision: number }[];
    expect(rows.find((row) => row.id === "PH-01-S03")?.revision).toBe(Number(added.revision));
    expect(rows.find((row) => row.id === "PH-01-S02")).toBeUndefined();
  });

  test("a set form naming a dropped identifier is refused and lands no new content (Q-14)", async () => {
    const target = createHarness();
    harness = target;

    // 1. The first write mints AC-01 and AC-02 through the tool, so both are
    //    historic.
    const firstForm = writeForm(
      target,
      "q14-first.yaml",
      documentForm(
        [
          '{type: "example", statement: "the first criterion"}',
          '{type: "example", statement: "the second criterion"}',
        ],
        [],
      ),
    );
    const first = await invoke(target, ["set", CHANGE_REF, "--from-file", firstForm], {
      "--from-file": firstForm,
      "--role": "contract-author",
    });
    expect(first.arm).toBe("contract");
    expect(storedContract(target).criteria.map((criterion) => criterion.id)).toEqual([
      "AC-01",
      "AC-02",
    ]);

    // 2. A set storing AC-01 alone drops AC-02.
    const dropForm = writeForm(
      target,
      "q14-drop.yaml",
      documentForm(['{id: "AC-01", type: "example", statement: "the first criterion"}'], []),
    );
    const dropped = await invoke(target, ["set", CHANGE_REF, "--from-file", dropForm], {
      "--from-file": dropForm,
      "--role": "contract-author",
    });
    expect(dropped.arm).toBe("contract");
    expect(storedContract(target).criteria.map((criterion) => criterion.id)).toEqual(["AC-01"]);

    // 3. A set form that names the dropped AC-02 for new content is refused, and
    //    nothing lands under the old identifier.
    const before = target.treeHash();
    const revivingForm = writeForm(
      target,
      "q14-revive.yaml",
      'criteria: [{id: "AC-02", type: "example", statement: "NEW content under a dropped id"}]\n',
    );
    const refused = await invoke(
      target,
      ["set", CHANGE_REF, "--section", "criteria", "--from-file", revivingForm],
      { "--section": "criteria", "--from-file": revivingForm, "--role": "contract-author" },
    );
    const error = refused.error as
      | { readonly code?: unknown; readonly summary?: unknown }
      | undefined;
    expect(error?.code).toBe("change.ref.unresolved");
    expect(String(error?.summary)).toContain("historic but no longer stored");
    expect(target.treeHash()).toBe(before);
    expect(storedContract(target).criteria.map((criterion) => criterion.id)).toEqual(["AC-01"]);
    const ids = await invoke(target, ["ids", CHANGE_REF], {});
    const rows = ids.identifiers as readonly { readonly id: string }[];
    expect(rows.find((row) => row.id === "AC-02")).toBeUndefined();
  });

  test("an offline write without a milestone expectation lands a milestone-carrying contract (N-14)", async () => {
    // No tracker credential and no pm-notes milestone: the expectation is
    // unknown, so no milestone rule applies (never the synthetic "no milestone").
    const target = createHarness();
    harness = target;
    const form = writeForm(
      target,
      "offline-milestone.yaml",
      [
        'title: "the offline milestone"',
        'kind: "feature"',
        'changeType: "feat"',
        "deliveryRequest:",
        '  title: "feat(GH-901): the offline milestone"',
        '  description: "The offline milestone lands with one declared delivery request."',
        'milestone: "M4: test milestone"',
        'goal: {statement: "the offline milestone", docs: none, scope: {in: ["the probe"]}, nonGoals: []}',
        "criteria:",
        '  - {type: "example", statement: "the criterion"}',
        "facts: []",
        "decisions: {taken: [], openQuestions: []}",
        "proofs: {obligations: [], tests: []}",
        "work:",
        '  phases: [{title: "Deliver the probe", goal: "the probe lands", criteria: ["AC-01"],',
        '    paths: ["packages/core/src/index.ts"], dependsOn: [], verify: [], steps: [],',
        "    handover: {required: false, nextInputs: []}}]",
        "",
      ].join("\n"),
    );
    const written = await invoke(target, ["set", CHANGE_REF, "--from-file", form], {
      "--from-file": form,
      "--role": "contract-author",
    });
    expect(written.arm).toBe("contract");
    expect(storedContract(target).milestone).toBe("M4: test milestone");
  });

  test("a none header is the exemption when the tracker read carries no milestone (S-2)", async () => {
    // S-2 (DEC-21, AC-F1-1): a tracker that was read and carries no milestone
    // makes `none` the exemption, never a milestone title.
    const noneForm = (target: Harness): string =>
      writeForm(
        target,
        "none-milestone.yaml",
        [
          'title: "the none milestone"',
          'kind: "feature"',
          'changeType: "feat"',
          "deliveryRequest:",
          '  title: "feat(GH-901): the none milestone"',
          '  description: "The none milestone lands with one declared delivery request."',
          'milestone: "none"',
          'goal: {statement: "the none milestone", docs: none, scope: {in: ["the probe"]}, nonGoals: []}',
          "criteria:",
          '  - {type: "example", statement: "the criterion"}',
          "facts: []",
          "decisions: {taken: [], openQuestions: []}",
          "proofs: {obligations: [], tests: []}",
          "work:",
          '  phases: [{title: "Deliver the probe", goal: "the probe lands", criteria: ["AC-01"],',
          '    paths: ["packages/core/src/index.ts"], dependsOn: [], verify: [], steps: [],',
          "    handover: {required: false, nextInputs: []}}]",
          "",
        ].join("\n"),
      );

    const readNoMilestone = createHarness({ milestone: { required: false } });
    try {
      const form = noneForm(readNoMilestone);
      const written = await invoke(readNoMilestone, ["set", CHANGE_REF, "--from-file", form], {
        "--from-file": form,
        "--role": "contract-author",
      });
      expect(written.arm).toBe("contract");
      expect(storedContract(readNoMilestone).milestone).toBe("none");
    } finally {
      readNoMilestone.dispose();
    }

    // A tracker that was read and names a milestone refuses the literal with the
    // true fact it read; no refusal claims a fact nobody read.
    const readMilestone = createHarness({
      milestone: { required: true, expected: "M6: Efficient change delivery" },
    });
    try {
      const form = noneForm(readMilestone);
      const refused = await invoke(readMilestone, ["set", CHANGE_REF, "--from-file", form], {
        "--from-file": form,
        "--role": "contract-author",
      });
      const error = refused.error as
        | { readonly code?: unknown; readonly summary?: unknown }
        | undefined;
      expect(error?.code).toBe("change.schema.invalid");
      expect(String(error?.summary)).toContain(
        "the `none` exemption applies only when the ticket carries none",
      );
      expect(readMilestone.readContractFile()).toBeUndefined();
    } finally {
      readMilestone.dispose();
    }
  });
});

describe("TC-CLI-001c write-time bare-directory path invariant (TC-03)", () => {
  test("a bare directory path is refused while trailing-slash, glob and file paths are accepted", async () => {
    const directory = "packages/core/src";
    const pathIsDirectory = (path: string): boolean => path === directory;
    const contractForPath = (path: string): unknown => {
      const parsed = yaml.parse(
        CONTRACT_V1.replace(
          'paths: ["packages/core/src/index.ts"]',
          `paths: ["${path}"]`,
        ),
      );
      if (!parsed.ok) throw new Error("the path fixture did not parse");
      return parsed.value;
    };

    const target = createHarness({ pathIsDirectory });
    harness = target;
    const treeHash = target.treeHash();
    const refused = await write(target, {
      verb: "set",
      idempotencyKey: "idem-03030303030303030303030303030303",
      form: { document: contractForPath(directory) },
    });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.code).toBe("change.schema.invalid");
      expect(refused.field).toBe("work.phases[0].paths[0].path");
      expect(refused.detail).toContain("trailing slash");
      expect(refused.writtenBytes).toBe(0);
    }
    expect(target.readContractFile()).toBeUndefined();
    expect(target.events()).toHaveLength(0);
    expect(target.commits).toHaveLength(0);
    expect(target.treeHash()).toBe(treeHash);
    target.dispose();
    harness = undefined;

    const acceptedPaths = ["packages/core/src/", "packages/core/src/**", "packages/core/src/index.ts"];
    for (const [index, path] of acceptedPaths.entries()) {
      const accepted = createHarness({ pathIsDirectory });
      try {
        const form = writeForm(
          accepted,
          `accepted-path-${String(index)}.yaml`,
          CONTRACT_V1.replace(
            'paths: ["packages/core/src/index.ts"]',
            `paths: ["${path}"]`,
          ),
        );
        const written = await invoke(accepted, ["set", CHANGE_REF, "--from-file", form], {
          "--from-file": form,
          "--role": "contract-author",
        });
        expect(written.arm).toBe("contract");
        expect(written.revision).toBe(1);
      } finally {
        accepted.dispose();
      }
    }
  });
});

describe("TC-CLI-001b set --section projects one section and never writes flags (F-7, F-12)", () => {
  test("a sectioned set writes only that section and checks the role against it", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    try {
      const form = writeForm(
        target,
        "section-criteria.yaml",
        'criteria: [{id: "AC-01", type: "example", statement: "the narrowed criterion"}]\n',
      );
      const written = await invoke(
        target,
        ["set", CHANGE_REF, "--section", "criteria", "--from-file", form],
        { "--section": "criteria", "--from-file": form, "--role": "acceptance-author" },
      );
      expect(written.arm).toBe("contract");
      expect(written.sections).toEqual(["criteria"]);
      const document = storedContract(target);
      expect(document.criteria.map((criterion) => criterion.statement)).toEqual([
        "the narrowed criterion",
      ]);
      expect(document.facts.map((fact) => fact.id)).toEqual(["VFACT-01"]);
      expect(document.work.phases.map((phase) => phase.id)).toEqual(["PH-01"]);
    } finally {
      target.dispose();
    }
  });

  test("a sectioned set of flags is refused: flags change only through classify", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    try {
      const form = writeForm(
        target,
        "section-flags.yaml",
        'flags: {active: ["security"], removed: [], risks: []}\n',
      );
      const refused = await invoke(
        target,
        ["set", CHANGE_REF, "--section", "flags", "--from-file", form],
        { "--section": "flags", "--from-file": form, "--role": "pm" },
      );
      expect((refused.error as { readonly code?: string } | undefined)?.code).toBe(
        "change.role.forbidden",
      );
      expect(target.readContractFile()).toBe(CONTRACT_V1);
      expect(target.commits).toHaveLength(0);
    } finally {
      target.dispose();
    }
  });
});

/** One `set --section work` form carrying exactly the given step rows. */
const workForm = (steps: readonly string[]): string =>
  [
    "work:",
    "  phases:",
    '    - {id: "PH-01", title: "Deliver the probe", goal: "the probe lands",',
    '       criteria: ["AC-01"], paths: ["packages/core/src/index.ts"], dependsOn: [], verify: [],',
    `       steps: [${steps.join(", ")}],`,
    "       handover: {required: false, nextInputs: []}}",
    "",
  ].join("\n");

/** Store the base document with one criterion and the given steps at revision 1. */
const seedSteps = async (target: Harness, steps: readonly string[]): Promise<void> => {
  const form = writeForm(
    target,
    "seed-steps.yaml",
    documentForm(['{id: "AC-01", type: "example", statement: "the first criterion"}'], steps),
  );
  const written = await invoke(target, ["set", CHANGE_REF, "--from-file", form], {
    "--from-file": form,
    "--role": "contract-author",
  });
  expect(written.arm).toBe("contract");
};

describe("TC-CLI-001 the identifier history is every stored identifier and one identifier never names two steps (S-3, S-4, S-5)", () => {
  test("an author-named identifier dropped by a set is never minted again for other content, and ids reports the first store (S-3)", async () => {
    const target = createHarness();
    harness = target;

    // 1. A full set stores AC-01 and a hand-named AC-02; neither is allocated.
    const first = writeForm(
      target,
      "s3-criteria-first.yaml",
      documentForm(
        [
          '{id: "AC-01", type: "example", statement: "the first criterion"}',
          '{id: "AC-02", type: "example", statement: "HAND-NAMED by the author"}',
        ],
        [],
      ),
    );
    const stored = await invoke(target, ["set", CHANGE_REF, "--from-file", first], {
      "--from-file": first,
      "--role": "contract-author",
    });
    expect(stored.allocations).toEqual([]);
    // T-3: the applied event names only the identifiers NEW to the history:
    // both criteria and the phase are author-named at the first store.
    const firstEvent = target
      .events()
      .filter((event) => event.kind === "contract.written")
      .at(-1);
    expect(firstEvent?.payload.storedIds).toEqual(["AC-01", "AC-02", "PH-01"]);

    // 2. A set storing AC-01 alone drops the author-named AC-02.
    const drop = writeForm(
      target,
      "s3-criteria-drop.yaml",
      'criteria: [{id: "AC-01", type: "example", statement: "the first criterion"}]\n',
    );
    await invoke(target, ["set", CHANGE_REF, "--section", "criteria", "--from-file", drop], {
      "--section": "criteria",
      "--from-file": drop,
      "--role": "contract-author",
    });
    expect(storedContract(target).criteria.map((criterion) => criterion.id)).toEqual(["AC-01"]);

    // 3. An id-less add is minted above the whole history: AC-03, never AC-02.
    const fresh = writeForm(
      target,
      "s3-criteria-add.yaml",
      '{item: {type: "example", statement: "NEW content after AC-02 was dropped"}}\n',
    );
    const created = await invoke(
      target,
      ["add", CHANGE_REF, "--section", "criteria", "--from-file", fresh],
      { "--section": "criteria", "--from-file": fresh, "--role": "contract-author" },
    );
    expect(created.allocations).toEqual([{ prefix: "AC", id: "AC-03" }]);
    expect(storedContract(target).criteria.map((criterion) => criterion.id)).toEqual([
      "AC-01",
      "AC-03",
    ]);

    // `contract ids` reports AC-03 at its minting revision and never AC-02.
    const ids = await invoke(target, ["ids", CHANGE_REF], {});
    const rows = ids.identifiers as readonly { readonly id: string; readonly revision: number }[];
    expect(rows.find((row) => row.id === "AC-03")?.revision).toBe(Number(created.revision));
    expect(rows.find((row) => row.id === "AC-02")).toBeUndefined();

    // A hand-named identifier first stored at revision 2 is reported at 2, not
    // at the revision that first wrote the section.
    const second = writeForm(
      target,
      "s3-criteria-second.yaml",
      [
        'criteria: [{id: "AC-01", type: "example", statement: "the first criterion"},',
        '  {id: "AC-03", type: "example", statement: "NEW content after AC-02 was dropped"},',
        '  {id: "AC-09", type: "example", statement: "named by the author at revision 4"}]',
        "",
      ].join("\n"),
    );
    const named = await invoke(
      target,
      ["set", CHANGE_REF, "--section", "criteria", "--from-file", second],
      { "--section": "criteria", "--from-file": second, "--role": "contract-author" },
    );
    expect(named.revision).toBe(4);
    // T-3: AC-01 and AC-03 are already in the history and only the author-named
    // AC-09 is new, so the payload stays proportional to the write; the reader
    // unions the events, so the first-store report is unchanged below.
    const namedEvent = target
      .events()
      .filter((event) => event.kind === "contract.written")
      .at(-1);
    expect(namedEvent?.payload.storedIds).toEqual(["AC-09"]);
    const later = await invoke(target, ["ids", CHANGE_REF], {});
    const laterRows = later.identifiers as readonly {
      readonly id: string;
      readonly revision: number;
    }[];
    expect(laterRows.find((row) => row.id === "AC-09")?.revision).toBe(4);
  });

  test("a hand-named step dropped by a set is never re-minted for other content (S-3)", async () => {
    const target = createHarness();
    harness = target;
    await seedSteps(target, ['{id: "PH-01-S07", action: "the hand-named action", verify: []}']);

    // A set drops the author-named S07.
    const dropForm = writeForm(target, "s3-step-drop.yaml", workForm([]));
    const dropped = await invoke(
      target,
      ["set", CHANGE_REF, "--section", "work", "--from-file", dropForm],
      { "--section": "work", "--from-file": dropForm, "--role": "contract-author" },
    );
    expect(dropped.arm).toBe("contract");
    expect(storedContract(target).work.phases[0]?.steps).toEqual([]);

    // The next id-less step is allocated above the historic S07: S08.
    const addForm = writeForm(
      target,
      "s3-step-add.yaml",
      workForm(['{action: "a NEW action, never stored before", verify: []}']),
    );
    const added = await invoke(
      target,
      ["set", CHANGE_REF, "--section", "work", "--from-file", addForm],
      { "--section": "work", "--from-file": addForm, "--role": "contract-author" },
    );
    expect(added.allocations).toEqual([{ prefix: "PH", id: "PH-01-S08" }]);
    expect(storedContract(target).work.phases[0]?.steps.map((step) => step.id)).toEqual([
      "PH-01-S08",
    ]);
  });

  test("a dropped step identifier named again in a set form is refused and lands nothing (S-4)", async () => {
    const target = createHarness();
    harness = target;
    await seedSteps(target, [
      '{action: "the first action", verify: []}',
      '{action: "the SECOND action, first content", verify: []}',
    ]);
    expect(storedContract(target).work.phases[0]?.steps.map((step) => step.id)).toEqual([
      "PH-01-S01",
      "PH-01-S02",
    ]);

    const dropForm = writeForm(
      target,
      "s4-step-drop.yaml",
      workForm(['{id: "PH-01-S01", action: "the first action", verify: []}']),
    );
    await invoke(target, ["set", CHANGE_REF, "--section", "work", "--from-file", dropForm], {
      "--section": "work",
      "--from-file": dropForm,
      "--role": "contract-author",
    });

    const before = target.treeHash();
    const reviveForm = writeForm(
      target,
      "s4-step-revive.yaml",
      workForm([
        '{id: "PH-01-S01", action: "the first action", verify: []}',
        '{id: "PH-01-S02", action: "NEW content under a dropped step id", verify: []}',
      ]),
    );
    const refused = await invoke(
      target,
      ["set", CHANGE_REF, "--section", "work", "--from-file", reviveForm],
      { "--section": "work", "--from-file": reviveForm, "--role": "contract-author" },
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

  test("a hand-named step beside an id-less one never stores one identifier twice (S-5)", async () => {
    const target = createHarness();
    harness = target;
    await seedSteps(target, ['{action: "the first action", verify: []}']);
    expect(storedContract(target).work.phases[0]?.steps.map((step) => step.id)).toEqual([
      "PH-01-S01",
    ]);

    // The form carries the stored S01, a brand-new hand-named S02 and an id-less
    // step. The id-less step is numbered above S02, never under the same id.
    const form = writeForm(
      target,
      "s5-step-form.yaml",
      workForm([
        '{id: "PH-01-S01", action: "the first action", verify: []}',
        '{id: "PH-01-S02", action: "the hand-named action", verify: []}',
        '{action: "the id-less action", verify: []}',
      ]),
    );
    const written = await invoke(
      target,
      ["set", CHANGE_REF, "--section", "work", "--from-file", form],
      { "--section": "work", "--from-file": form, "--role": "contract-author" },
    );
    expect(written.allocations).toEqual([{ prefix: "PH", id: "PH-01-S03" }]);
    const steps = storedContract(target).work.phases[0]?.steps.map((step) => step.id) ?? [];
    expect(steps).toEqual(["PH-01-S01", "PH-01-S02", "PH-01-S03"]);
    expect(new Set(steps).size).toBe(steps.length);
  });

  test("two steps of one set form under one identifier are refused with the top-level duplicate message (T-7)", async () => {
    const target = createHarness();
    harness = target;
    await seedSteps(target, ['{action: "the first action", verify: []}']);
    const before = target.treeHash();

    const form = writeForm(
      target,
      "t7-step-duplicate.yaml",
      workForm([
        '{id: "PH-01-S01", action: "the first action", verify: []}',
        '{id: "PH-01-S04", action: "the hand-named action", verify: []}',
        '{id: "PH-01-S04", action: "the SAME identifier, second content", verify: []}',
      ]),
    );
    const refused = await invoke(
      target,
      ["set", CHANGE_REF, "--section", "work", "--from-file", form],
      { "--section": "work", "--from-file": form, "--role": "contract-author" },
    );
    const error = refused.error as
      | { readonly code?: unknown; readonly summary?: unknown }
      | undefined;
    expect(error?.code).toBe("change.id.duplicate");
    expect(String(error?.summary)).toContain("PH-01-S04 is stored more than once");
    expect(target.treeHash()).toBe(before);
    expect(storedContract(target).work.phases[0]?.steps.map((step) => step.id)).toEqual([
      "PH-01-S01",
    ]);
  });
});

describe("TC-CLI-001d a creation set declares the delivery metadata and records the marker (GH-496, AC-11)", () => {
  const creationForm = (header: readonly string[]): string =>
    [
      'title: "the creation probe"',
      'kind: "feature"',
      ...header,
      'goal: {statement: "the creation probe", docs: none, scope: {in: ["the probe"]}, nonGoals: []}',
      "criteria:",
      '  - {type: "example", statement: "the criterion"}',
      "facts: []",
      "decisions: {taken: [], openQuestions: []}",
      "proofs: {obligations: [], tests: []}",
      "work:",
      "  phases:",
      '    - {title: "Deliver the probe", goal: "the probe lands", criteria: ["AC-01"],',
      '       paths: ["packages/core/src/index.ts"], dependsOn: [], verify: [], steps: [],',
      "       handover: {required: false, nextInputs: []}}",
      "",
    ].join("\n");

  test("a creation without changeType is refused naming the field and lands nothing", async () => {
    const target = createHarness();
    try {
      const form = writeForm(
        target,
        "creation-no-type.yaml",
        creationForm([
          "deliveryRequest:",
          '  title: "feat(GH-901): the creation probe"',
          '  description: "The creation probe lands."',
        ]),
      );
      const refused = await invoke(target, ["set", CHANGE_REF, "--from-file", form], {
        "--from-file": form,
        "--role": "contract-author",
      });
      const error = refused.error as { readonly code?: unknown; readonly summary?: unknown };
      expect(error.code).toBe("change.schema.invalid");
      expect(String(error.summary)).toContain("changeType");
      expect(target.readContractFile()).toBeUndefined();
      expect(target.commits).toHaveLength(0);
    } finally {
      target.dispose();
    }
  });

  test("a creation without deliveryRequest is refused naming the field and lands nothing", async () => {
    const target = createHarness();
    try {
      const form = writeForm(
        target,
        "creation-no-request.yaml",
        creationForm(['changeType: "feat"']),
      );
      const refused = await invoke(target, ["set", CHANGE_REF, "--from-file", form], {
        "--from-file": form,
        "--role": "contract-author",
      });
      const error = refused.error as { readonly code?: unknown; readonly summary?: unknown };
      expect(error.code).toBe("change.schema.invalid");
      expect(String(error.summary)).toContain("deliveryRequest");
      expect(target.readContractFile()).toBeUndefined();
      expect(target.commits).toHaveLength(0);
    } finally {
      target.dispose();
    }
  });

  test("a creation with both records deliveryMetadata: declared on its contract.written", async () => {
    const target = createHarness();
    try {
      const form = writeForm(
        target,
        "creation-with-metadata.yaml",
        creationForm([
          'changeType: "feat"',
          "deliveryRequest:",
          '  title: "feat(GH-901): the creation probe"',
          '  description: "The creation probe lands."',
        ]),
      );
      const written = await invoke(target, ["set", CHANGE_REF, "--from-file", form], {
        "--from-file": form,
        "--role": "contract-author",
      });
      expect(written.arm).toBe("contract");
      const event = target.events().find((entry) => entry.kind === "contract.written");
      expect(event?.payload.deliveryMetadata).toBe("declared");
    } finally {
      target.dispose();
    }
  });
});

describe("TC-CLI-001c an over-cap command-path write refuses and leaves the stored document readable (U-1)", () => {
  test("a set form past the declared cap answers a typed refusal and leaves the stored document readable", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const before = target.readContractFile();
    const form = writeForm(
      target,
      "over-cap-goal.yaml",
      [
        "goal:",
        `  statement: "${"x".repeat(CONTRACT_MAX_BYTES)}"`,
        "  docs: none",
        '  scope: {in: ["the probe"], interfaces: []}',
        "  nonGoals: []",
        "",
      ].join("\n"),
    );
    const refused = await invoke(target, ["set", CHANGE_REF, "--from-file", form], {
      "--from-file": form,
      "--role": "contract-author",
    });
    const error = refused.error as
      | { readonly code?: unknown; readonly summary?: unknown }
      | undefined;
    expect(error?.code).toBe("change.budget.exceeded");
    expect(String(error?.summary)).toContain(String(CONTRACT_MAX_BYTES));
    expect(String(error?.summary)).toContain("nothing is truncated");
    // The stored document is byte-identical and still reads at revision 1.
    expect(target.readContractFile()).toBe(before);
    expect(target.commits).toHaveLength(0);
    expect(storedContract(target).revision).toBe(1);
  });
});
