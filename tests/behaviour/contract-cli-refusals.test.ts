/**
 * TC-CLI-006 / TC-CLI-007 — the role channel, the unknown-identifier refusal and
 * the "state plus next command, never interactive" rule (AC-F2-6, AC-F2-7,
 * AC-G1-6, NFR-1).
 */
import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runContractWrite } from "@delivery-os/core";
import { CHANGE_WRITER_ROLES } from "@delivery-os/core/contracts";
import {
  CHANGE_REF,
  CONTRACT_V1,
  createHarness,
  criterionItem,
  type Harness,
  invoke,
  write,
  writeForm,
  yaml,
} from "../fixtures/contract/write/harness";

const ROOT = process.cwd();

let harness: Harness | undefined;
afterEach(() => {
  harness?.dispose();
  harness = undefined;
});

const add = async (
  target: Harness,
  role: string | undefined,
  extra: Readonly<Record<string, string | true>> = {},
): Promise<Record<string, unknown>> => {
  const path = writeForm(target, "item.yaml", criterionItem("a new criterion"));
  return invoke(target, ["add", CHANGE_REF, "--section", "criteria", "--from-file", path], {
    "--section": "criteria",
    "--from-file": path,
    ...(role === undefined ? {} : { "--role": role }),
    ...extra,
  });
};

const summaryOf = (outcome: Record<string, unknown>): string =>
  String((outcome.error as { summary?: string } | undefined)?.summary ?? "");

const codeOf = (outcome: Record<string, unknown>): string | undefined =>
  (outcome.error as { code?: string } | undefined)?.code;

describe("TC-CLI-006 a non-author proofs write and an unknown identifier are refused with the next command", () => {
  test("a non-author proofs write and an unknown identifier are refused with the next command", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;

    // The five declared roles, and every write carries --role.
    expect([...CHANGE_WRITER_ROLES]).toEqual([
      "pm",
      "owner",
      "coder",
      "contract-author",
      "acceptance-author",
    ]);
    const withoutRole = await add(target, undefined);
    expect(codeOf(withoutRole)).toBe("change.schema.invalid");
    expect(summaryOf(withoutRole)).toContain("role");

    // An undeclared role is the transaction's schema refusal, naming the field.
    const undeclared = await runContractWrite(target.runtime, {
      changeRef: CHANGE_REF,
      role: "reviewer" as never,
      verb: "add",
      idempotencyKey: "idem-0123456789abcdef0123456789abcdef",
      generatedBy: "contract add@0.1.0",
      section: "criteria",
      form: { item: { type: "example", statement: "x" } },
    });
    expect(undeclared.ok).toBe(false);
    if (!undeclared.ok) {
      expect(undeclared.code).toBe("change.schema.invalid");
      expect(undeclared.field).toBe("role");
    }

    // A declared role without rights over the section.
    const coder = await add(target, "coder");
    expect(codeOf(coder)).toBe("change.role.forbidden");

    // Only the contract author writes proofs; the refusal carries a mechanical
    // RFIND in the envelope and writes no artifact byte.
    const hashBefore = target.treeHash();
    const proofsPath = writeForm(
      target,
      "proof.yaml",
      `{item: {criterion: "AC-01", establishes: "it holds", observable: "the output",
  predicate: "exit 0", method: "test", notProven: "nothing",
  expectedOnBase: "unknown", requiredForMerge: true}}\n`,
    );
    const proofs = await invoke(
      target,
      ["add", CHANGE_REF, "--section", "proofs", "--from-file", proofsPath],
      { "--section": "proofs", "--from-file": proofsPath, "--role": "pm" },
    );
    expect(codeOf(proofs)).toBe("change.role.forbidden");
    expect(summaryOf(proofs)).toMatch(/finding RFIND-[0-9]{2}/u);
    expect(target.treeHash()).toBe(hashBefore);

    // An unknown identifier lists the existing set and the next command.
    const unknown = await add(target, "contract-author", { "--id": "AC-99" });
    expect(codeOf(unknown)).toBe("change.ref.unresolved");
    expect(summaryOf(unknown)).toContain("AC-01");
    expect(summaryOf(unknown)).toContain("next: contract");

    // A superseded or stale identifier fails the same way; nothing is guessed.
    const proofUnknown = await invoke(
      target,
      ["add", CHANGE_REF, "--section", "proofs", "--id", "PROOF-99"],
      {
        "--section": "proofs",
        "--id": "PROOF-99",
        "--from-file": proofsPath,
        "--role": "contract-author",
      },
    );
    expect(codeOf(proofUnknown)).toBe("change.ref.unresolved");
    expect(summaryOf(proofUnknown)).not.toContain("PROOF-99 will");
  });
});

describe("TC-CLI-007 every contract write reports state and the next allowed command and none is interactive", () => {
  test("every contract write reports state and the next allowed command and none is interactive", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;

    const success = await add(target, "contract-author");
    expect(success.arm).toBe("contract");
    expect(typeof success.revision).toBe("number");
    expect(String(success.generation)).toMatch(/^gen-[a-f0-9]{16}$/u);
    expect(String(success.nextCommand)).toContain("contract");

    // The stale-revision refusal reports the observed revision.
    const staleForm = writeForm(target, "stale.yaml", criterionItem("a different criterion"));
    const stale = await invoke(
      target,
      ["add", CHANGE_REF, "--section", "criteria", "--from-file", staleForm],
      {
        "--section": "criteria",
        "--from-file": staleForm,
        "--role": "contract-author",
        "--expect-revision": "1",
      },
    );
    expect(codeOf(stale)).toBe("change.revision.stale");
    expect(summaryOf(stale)).toContain("observed revision 2");
    expect(summaryOf(stale)).toContain("next: contract");

    // The stale-generation refusal reports the observed generation.
    const generationForm = writeForm(
      target,
      "generation.yaml",
      criterionItem("a criterion for the generation attempt"),
    );
    const staleGeneration = await invoke(
      target,
      ["add", CHANGE_REF, "--section", "criteria", "--from-file", generationForm],
      {
        "--section": "criteria",
        "--from-file": generationForm,
        "--role": "contract-author",
        "--expect-generation": "gen-0000000000000000",
      },
    );
    expect(codeOf(staleGeneration)).toBe("change.generation.stale");
    expect(summaryOf(staleGeneration)).toContain("observed generation gen-");

    // No command reads stdin, prompts or opens the terminal.
    const source = readFileSync(join(ROOT, "packages/cli/src/commands/contract.ts"), "utf8");
    for (const token of ["readline", "process.stdin", "createInterface", "prompt("]) {
      expect(source).not.toContain(token);
    }
  });
});

describe("TC-CLI-007 write-time projected plan validation (TC-05)", () => {
  test("a projected plan error is refused at the plan field and a valid set lands revision 1", async () => {
    const target = createHarness();
    harness = target;
    const invalidParsed = yaml.parse(
      CONTRACT_V1.replace('paths: ["packages/core/src/index.ts"]', "paths: []"),
    );
    if (!invalidParsed.ok) throw new Error("the empty-scope fixture did not parse");
    const invalid = await write(target, {
      verb: "set",
      idempotencyKey: "idem-05050505050505050505050505050505",
      form: { document: invalidParsed.value },
    });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.code).toBe("change.schema.invalid");
      expect(invalid.field).toBe("plan.scope.files");
      expect(invalid.detail).toContain("scope.files");
      expect(invalid.writtenBytes).toBe(0);
    }
    expect(target.readContractFile()).toBeUndefined();
    expect(target.events()).toHaveLength(0);
    expect(target.commits).toHaveLength(0);

    const form = writeForm(target, "valid-set.yaml", CONTRACT_V1);
    const written = await invoke(target, ["set", CHANGE_REF, "--from-file", form], {
      "--from-file": form,
      "--role": "contract-author",
    });
    expect(written.arm).toBe("contract");
    expect(written.revision).toBe(1);
    expect(written.sections).toEqual(["goal", "criteria", "facts", "decisions", "proofs", "work"]);
  });
});

describe("TC-CLI-007 a change with no contract names the failing input and the first action (R-2)", () => {
  test("the stored-document refusal names the first action, not a failing next command", async () => {
    const target = createHarness();
    harness = target;
    const refused = await add(target, "contract-author");
    expect(codeOf(refused)).toBe("change.schema.invalid");
    expect(summaryOf(refused)).toContain("no contract is stored");
    expect(summaryOf(refused)).toContain(`next: contract set ${CHANGE_REF}`);
  });
});
