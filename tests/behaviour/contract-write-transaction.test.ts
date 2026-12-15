/**
 * TC-WRITE-001 — the contract write runs the delivered transaction order with
 * one write path (AC-F7-1, AC-G1-8, NFR-1, DEC-4).
 *
 * The case drives the real `contract` command definition over the real store
 * adapter, the real capsule producer and a recording commit primitive, and it
 * asserts the one ordered outcome: one commit, the declared staged set and the
 * report. A structural half asserts there is no second write path.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { messageMetaOf, runContractWrite } from "@delivery-os/core";
import type { ContractYamlPort } from "@delivery-os/core/contracts";
import { createContractCommandDefinition } from "../../packages/cli/src/commands/contract";
import {
  CHANGE_REF,
  CONTRACT_V1,
  NOW,
  createHarness,
  type Harness,
  storedContract,
  yaml,
} from "../fixtures/contract/write/harness";

const ROOT = process.cwd();
const read = (relative: string): string => readFileSync(join(ROOT, relative), "utf8");

let harness: Harness | undefined;
afterEach(() => {
  harness?.dispose();
  harness = undefined;
});

const invoke = async (
  target: Harness,
  argv: readonly string[],
  flags: Readonly<Record<string, string | true>>,
): Promise<Record<string, unknown>> => {
  const definition = createContractCommandDefinition(target.command);
  const outcome = (await definition.handler({
    command: "contract",
    positionals: argv,
    flags,
    argv: ["contract", ...argv],
    brand: { binaryName: "jaiship" },
  } as never)) as Record<string, unknown>;
  return "data" in outcome ? (outcome.data as Record<string, unknown>) : outcome;
};

describe("TC-WRITE-001 the contract write runs the delivered transaction order with one write path", () => {
  test("the contract write runs the delivered transaction order with one write path", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const itemPath = join(target.root, "item.yaml");
    writeFileSync(
      itemPath,
      '{section: "criteria", item: {type: "example", statement: "the third criterion"}}\n',
      "utf8",
    );

    const outcome = await invoke(
      target,
      ["add", CHANGE_REF, "--section", "criteria", "--from-file", itemPath],
      { "--section": "criteria", "--from-file": itemPath, "--role": "contract-author" },
    );

    // One write, one commit through the delivered primitive.
    expect(outcome.arm).toBe("contract");
    expect(target.commits).toHaveLength(1);
    const commit = target.commits[0];
    expect(commit?.files).toEqual([
      join(target.root, target.folder, "chg-GH-901-contract.yaml"),
      join(target.root, target.folder, "events.jsonl"),
    ]);
    expect(commit?.subject).toBe("feat(contract): contract add");
    expect(String(commit?.body)).toContain(`Refs: ${CHANGE_REF}`);
    // GH-521 PH-08-S03: the context carries stored contract metadata and the
    // resulting revision (stored revision 1 -> 2).
    expect(String(commit?.body)).toContain("Contract-Revision: 2");
    expect(String(commit?.body)).toContain("Role: contract-author");

    // The report names the revision, the generation, the commit and the verdict.
    expect(outcome.revision).toBe(2);
    expect(String(outcome.generation)).toMatch(/^gen-[a-f0-9]{16}$/u);
    expect(outcome.commitSha).toBe("commit-1");
    expect(outcome.replayed).toBe(false);
    expect(outcome.nextCommand).toContain("contract");

    // The stored document carries the allocated identifier and the one event.
    const document = storedContract(target);
    expect(document.criteria.map((criterion) => criterion.id)).toEqual(["AC-01", "AC-02", "AC-03"]);
    expect(target.events().filter((event) => event.kind === "contract.written")).toHaveLength(1);
    // F-28: the provenance names the verb that wrote the file, not `set` always.
    expect(document.generatedBy).toBe("contract add@0.1.0");
  });

  test("the message context uses stored metadata, the resulting revision, and a supplied operation timestamp", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    let clockCalls = 0;
    const outcome = await runContractWrite(
      {
        ...target.runtime,
        nowIso: () => {
          clockCalls += 1;
          return NOW;
        },
        messageMeta: () => messageMetaOf({ toolName: "jaiship", toolVersion: "0.5.0" }),
      },
      {
        changeRef: CHANGE_REF,
        role: "contract-author",
        verb: "add",
        idempotencyKey: "idem-message-context-000000000000000000000000000000",
        generatedBy: "contract add@0.1.0",
        section: "criteria",
        form: { item: { type: "example", statement: "the context-pinned criterion" } },
      },
    );
    expect(outcome.ok).toBe(true);
    expect(clockCalls).toBeGreaterThan(0);
    expect(target.commits).toHaveLength(1);
    const commit = target.commits[0];
    expect(commit?.subject).toBe("feat(contract): contract add");
    expect(String(commit?.body)).toContain("Contract-Revision: 2");
    expect(String(commit?.body)).toContain("Role: contract-author");
    expect(String(commit?.body)).toContain("Generated-by: jaiship/0.5.0+templates/1");
    expect(String(commit?.body)).toContain(`Refs: ${CHANGE_REF}`);
  });

  test("a creation carries no identifier and its step is allocated PH-<nn>-S<nn> (F-8, F-15)", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const itemPath = join(target.root, "phase.yaml");
    writeFileSync(
      itemPath,
      [
        '{section: "work", item: {title: "deliver the second probe", goal: "the second probe lands",',
        '  criteria: ["AC-01"], paths: ["packages/core/src/index.ts"], dependsOn: [],',
        '  verify: [], steps: [{action: "write the second probe", verify: []}],',
        "  handover: {required: false, nextInputs: []}}}",
        "",
      ].join("\n"),
      "utf8",
    );

    const outcome = await invoke(
      target,
      ["add", CHANGE_REF, "--section", "work", "--from-file", itemPath],
      { "--section": "work", "--from-file": itemPath, "--role": "contract-author" },
    );
    expect(outcome.arm).toBe("contract");
    expect(outcome.allocations).toEqual([
      { prefix: "PH", id: "PH-02" },
      { prefix: "PH", id: "PH-02-S01" },
    ]);
    const document = storedContract(target);
    expect(document.work.phases.map((phase) => phase.id)).toEqual(["PH-01", "PH-02"]);
    expect(document.work.phases[1]?.steps[0]?.id).toBe("PH-02-S01");
    const bytes = target.readContractFile() ?? "";
    expect(bytes).not.toContain("alias");
  });

  test("a commit-primitive refusal keeps its declared code and kind (F-3)", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const itemPath = join(target.root, "item-f3.yaml");
    writeFileSync(
      itemPath,
      '{section: "criteria", item: {type: "example", statement: "the F-3 criterion"}}\n',
      "utf8",
    );
    target.setCommitRefusal(true);
    const refused = await invoke(
      target,
      ["add", CHANGE_REF, "--section", "criteria", "--from-file", itemPath],
      { "--section": "criteria", "--from-file": itemPath, "--role": "contract-author" },
    );
    const error = refused.error as { readonly kind?: unknown; readonly code?: unknown } | undefined;
    expect(error?.kind).toBe("commit");
    expect(error?.code).toBe("commit.staging-blocked-untracked");
    // The file and the event were rolled back, so no byte landed.
    expect(storedContract(target).criteria).toHaveLength(2);
    expect(target.commits).toHaveLength(0);
  });

  test("a receipt with no stored document refuses with a declared code (N-16)", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const itemPath = join(target.root, "item-n16.yaml");
    writeFileSync(
      itemPath,
      '{section: "criteria", item: {type: "example", statement: "the N-16 criterion"}}\n',
      "utf8",
    );
    const args = ["add", CHANGE_REF, "--section", "criteria", "--from-file", itemPath];
    const flags = {
      "--section": "criteria",
      "--from-file": itemPath,
      "--role": "contract-author",
    } as const;
    const first = await invoke(target, args, flags);
    expect(first.arm).toBe("contract");
    // Remove the stored file by hand; the receipt stays in the capsule.
    rmSync(join(target.root, target.folder, "chg-GH-901-contract.yaml"));
    const retried = await invoke(target, args, flags);
    const error = retried.error as { readonly code?: unknown } | undefined;
    expect(error?.code).toBe("change.schema.invalid");
    expect(String(retried.error)).not.toContain("fallback.internal");
  });

  test("a document the reader cannot parse is refused before it lands (U-1)", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const real = target.runtime.yaml;
    // The stored bytes parse; the canonical bytes this write would land do not.
    const refusing: ContractYamlPort = {
      parse: (text) =>
        text.includes("the reader-fails marker")
          ? { ok: false, reason: "parse" }
          : real.parse(text),
    };
    const parsed = yaml.parse(CONTRACT_V1);
    if (!parsed.ok) throw new Error("the seed contract does not parse");
    const value = JSON.parse(JSON.stringify(parsed.value)) as { goal: { statement: string } };
    value.goal.statement = "the reader-fails marker";
    const before = target.readContractFile();

    const outcome = await runContractWrite(
      { ...target.runtime, yaml: refusing },
      {
        changeRef: CHANGE_REF,
        role: "contract-author",
        verb: "set",
        idempotencyKey: "idem-cccccccccccccccccccccccccccccccc",
        generatedBy: "contract set@0.1.0",
        form: { document: value },
      },
    );
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.code).toBe("change.schema.invalid");
      expect(String(outcome.detail)).toContain("does not parse");
      expect(String(outcome.detail)).toContain("nothing is written");
    }
    // The exact bytes the write would have landed were refused before the
    // transaction wrote or committed anything.
    expect(target.readContractFile()).toBe(before);
    expect(target.commits).toHaveLength(0);
    expect(target.events().filter((event) => event.kind === "contract.written")).toHaveLength(0);
  });

  test("the change modules import the delivered transaction and expose no second write function", () => {
    const writePath = read("packages/core/src/domain/contract-write.ts");
    expect(writePath).toContain("runTypedChangeWrite");
    expect(writePath).not.toContain("writeFileSync");
    expect(writePath).not.toContain("spawnSync");
    expect(writePath).not.toContain("execSync");
    const command = read("packages/cli/src/commands/contract.ts");
    expect(command).not.toContain("node:fs");
    expect(command).not.toContain("child_process");
    // One transaction surface: the module imports the delivered runner, not a copy.
    expect(read("packages/core/src/domain/change-write-transaction.ts")).toContain(
      "export const runTypedChangeWrite",
    );
  });
});
