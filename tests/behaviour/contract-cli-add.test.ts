/**
 * TC-CLI-002 — `contract add` appends one item or a list, and `--id` updates
 * without renumbering (AC-F2-2, AC-G1-6, DM-2, DM-3).
 */
import { afterEach, describe, expect, test } from "bun:test";
import {
  CHANGE_REF,
  CONTRACT_V1,
  createHarness,
  criterionItem,
  type Harness,
  invoke,
  storedContract,
  writeForm,
} from "../fixtures/contract/write/harness";

let harness: Harness | undefined;
afterEach(() => {
  harness?.dispose();
  harness = undefined;
});

const add = async (
  target: Harness,
  name: string,
  text: string,
  extra: Readonly<Record<string, string | true>> = {},
): Promise<Record<string, unknown>> => {
  const path = writeForm(target, name, text);
  return invoke(target, ["add", CHANGE_REF, "--section", "criteria", "--from-file", path], {
    "--section": "criteria",
    "--from-file": path,
    "--role": "contract-author",
    ...extra,
  });
};

describe("TC-CLI-002 contract add appends one item or a list, and --id updates without renumbering", () => {
  test("contract add appends one item or a list, and --id updates without renumbering", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;

    const single = await add(target, "one.yaml", criterionItem("the third criterion"));
    expect(single.allocations).toEqual([{ prefix: "AC", id: "AC-03" }]);
    expect(single.revision).toBe(2);

    const list = await add(
      target,
      "list.yaml",
      `{items: [
  {type: "property", statement: "the fourth criterion"},
  {type: "property", statement: "the fifth criterion"}
]}
`,
    );
    expect(list.allocations).toEqual([
      { prefix: "AC", id: "AC-04" },
      { prefix: "AC", id: "AC-05" },
    ]);
    expect(list.revision).toBe(3);

    const updated = await add(
      target,
      "update.yaml",
      criterionItem("the second criterion, tightened"),
      { "--id": "AC-02" },
    );
    expect(updated.revision).toBe(4);
    expect(updated.allocations).toEqual([]);

    const document = storedContract(target);
    expect(document.criteria.map((criterion) => criterion.id)).toEqual([
      "AC-01",
      "AC-02",
      "AC-03",
      "AC-04",
      "AC-05",
    ]);
    expect(document.criteria[1]?.statement).toBe("the second criterion, tightened");
    expect(String(updated.nextCommand)).toContain("contract");
  });

  test("an alias is substituted only as a whole reference and a nested alias is refused (N-5)", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const embedded = await add(
      target,
      "alias-embedded.yaml",
      '{item: {alias: "sync", type: "example", statement: "the asynchronous probe stays asynchronous"}}\n',
    );
    expect(embedded.allocations).toEqual([{ prefix: "AC", id: "AC-03" }]);
    const document = storedContract(target);
    // The alias `sync` inside `asynchronous` is untouched.
    expect(document.criteria[2]?.statement).toBe("the asynchronous probe stays asynchronous");

    const nested = await add(
      target,
      "alias-nested.yaml",
      `{items: [
  {alias: "run", type: "example", statement: "the first"},
  {alias: "runs", type: "example", statement: "the second"}
]}
`,
    );
    const error = nested.error as
      | { readonly code?: unknown; readonly summary?: unknown }
      | undefined;
    expect(error?.code).toBe("change.schema.invalid");
    expect(String(error?.summary)).toContain("substring");
  });

  test("a mixed list allocates the creation in either order (F-9)", async () => {
    const updateFirst = createHarness({ contract: CONTRACT_V1 });
    try {
      const outcome = await add(
        updateFirst,
        "mixed-update-first.yaml",
        `{items: [
  {id: "AC-01", type: "example", statement: "the first criterion, tightened"},
  {type: "property", statement: "the mixed creation"}
]}
`,
      );
      expect(outcome.allocations).toEqual([{ prefix: "AC", id: "AC-03" }]);
      const document = storedContract(updateFirst);
      expect(document.criteria.map((criterion) => criterion.id)).toEqual([
        "AC-01",
        "AC-02",
        "AC-03",
      ]);
      expect(document.criteria[0]?.statement).toBe("the first criterion, tightened");
      expect(document.criteria[2]?.statement).toBe("the mixed creation");
    } finally {
      updateFirst.dispose();
    }

    const creationFirst = createHarness({ contract: CONTRACT_V1 });
    try {
      const outcome = await add(
        creationFirst,
        "mixed-creation-first.yaml",
        `{items: [
  {type: "property", statement: "the mixed creation"},
  {id: "AC-01", type: "example", statement: "the first criterion, tightened"}
]}
`,
      );
      expect(outcome.allocations).toEqual([{ prefix: "AC", id: "AC-03" }]);
      const document = storedContract(creationFirst);
      expect(document.criteria.map((criterion) => criterion.id)).toEqual([
        "AC-01",
        "AC-02",
        "AC-03",
      ]);
      expect(document.criteria[2]?.statement).toBe("the mixed creation");
    } finally {
      creationFirst.dispose();
    }
  });
});

describe("TC-CLI-002 a replayed alias-carrying write returns its mapping (R-7)", () => {
  test("a stale retry of an alias write returns the alias-to-identifier mapping", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const text = '{item: {alias: "sync", type: "example", statement: "the alias write"}}\n';
    const first = await add(target, "alias-replay.yaml", text);
    expect(first.arm).toBe("contract");
    expect(first.allocations).toEqual([{ prefix: "AC", id: "AC-03" }]);
    expect(first.aliases).toEqual({ sync: "AC-03" });

    // A later write lands in between.
    const later = await add(target, "later.yaml", criterionItem("the later criterion"));
    expect(later.arm).toBe("contract");

    // The same alias command retried replays and returns the first mapping.
    const replay = await add(target, "alias-replay.yaml", text);
    expect(replay.replayed).toBe(true);
    expect(replay.allocations).toEqual([{ prefix: "AC", id: "AC-03" }]);
    expect(replay.aliases).toEqual({ sync: "AC-03" });
  });
});
