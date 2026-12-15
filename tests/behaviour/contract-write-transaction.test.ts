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
import { collectContractIdentifiers, messageMetaOf, runContractWrite } from "@delivery-os/core";
import { CONTRACT_PATH_SYNC_MAX_ENTRIES, type ContractYamlPort } from "@delivery-os/core/contracts";
import { createContractCommandDefinition } from "../../packages/cli/src/commands/contract";
import {
  CHANGE_REF,
  CONTRACT_V1,
  NOW,
  createHarness,
  type Harness,
  storedContract,
  write,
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
        '{section: "work", item: {title: "Deliver the second probe", goal: "the second probe lands",',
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

  test("TC-06 contract path-sync lands one revision keeping identifiers, one event and one commit", async () => {
    const withStepPaths = CONTRACT_V1.replace(
      'paths: ["packages/core/src/index.ts"]',
      'paths: ["packages/core/src/index.ts", "packages/core/src/keep.ts"]',
    ).replace(
      "steps: [],",
      'steps: [{id: "PH-01-S01", action: "write the probe", paths: ["packages/core/src/index.ts", "packages/core/src/keep.ts"], verify: []}],',
    );
    const target = createHarness({ contract: withStepPaths });
    harness = target;
    const before = storedContract(target);
    const beforeIds = collectContractIdentifiers(before);
    const beforeFlags = before.flags;
    const formPath = join(target.root, "path-sync.yaml");
    writeFileSync(
      formPath,
      [
        'phase: "PH-01"',
        "add:",
        "  - packages/core/src/new.ts",
        "  - {path: packages/core/src/read-only.ts, access: read}",
        "remove:",
        "  - packages/core/src/index.ts",
        "",
      ].join("\n"),
      "utf8",
    );
    const flags = { "--from-file": formPath, "--role": "coder" } as const;
    const argv = ["path-sync", CHANGE_REF, "--from-file", formPath] as const;

    const outcome = await invoke(target, argv, flags);
    expect(outcome.arm).toBe("contract");
    expect(outcome.revision).toBe(2);
    expect(outcome.commitSha).toBe("commit-1");
    expect(outcome.replayed).toBe(false);
    expect(outcome.sections).toEqual(["work"]);
    expect(String(outcome.nextCommand)).toContain("contract");
    expect(target.commits).toHaveLength(1);
    expect(target.commits[0]?.files).toEqual([
      join(target.root, target.folder, "chg-GH-901-contract.yaml"),
      join(target.root, target.folder, "events.jsonl"),
    ]);

    const after = storedContract(target);
    expect(after.revision).toBe(2);
    expect(after.generatedBy).toBe("contract path-sync@0.1.0");
    expect(collectContractIdentifiers(after)).toEqual(beforeIds);
    expect(after.flags).toEqual(beforeFlags);
    expect(after.work.phases[0]?.paths.map((entry) => entry.path)).toEqual([
      "packages/core/src/keep.ts",
      "packages/core/src/new.ts",
      "packages/core/src/read-only.ts",
    ]);
    expect(after.work.phases[0]?.paths[2]?.access).toBe("read");
    expect(after.work.phases[0]?.steps[0]?.paths?.map((entry) => entry.path)).toEqual([
      "packages/core/src/keep.ts",
    ]);

    const written = target.events().filter((event) => event.kind === "contract.written");
    expect(written).toHaveLength(1);
    expect(Object.keys(written[0]?.payload ?? {}).sort()).toEqual([
      "reason",
      "revision",
      "sections",
      "throughCommand",
    ]);
    expect(written[0]?.payload.throughCommand).toBe("path-sync");
    expect(written[0]?.payload.sections).toEqual(["work"]);
    expect(written[0]?.payload.revision).toBe(2);

    // Replay returns the recorded result with no second revision, event or commit.
    const replay = await invoke(target, argv, flags);
    expect(replay.replayed).toBe(true);
    expect(replay.revision).toBe(2);
    expect(target.commits).toHaveLength(1);
    expect(target.events().filter((event) => event.kind === "contract.written")).toHaveLength(1);

    // The contract-author role is admitted as well; a PM call is forbidden.
    const authorForm = join(target.root, "path-sync-author.yaml");
    writeFileSync(authorForm, 'phase: "PH-01"\nadd:\n  - packages/core/src/author.ts\n', "utf8");
    const authored = await invoke(target, ["path-sync", CHANGE_REF, "--from-file", authorForm], {
      "--from-file": authorForm,
      "--role": "contract-author",
    });
    expect(authored.arm).toBe("contract");
    expect(authored.revision).toBe(3);
    const forbidden = await write(target, {
      verb: "path-sync",
      role: "pm",
      idempotencyKey: "idem-06060606060606060606060606060606",
      form: { phase: "PH-01", add: ["packages/core/src/pm.ts"] },
    });
    expect(forbidden.ok).toBe(false);
    if (!forbidden.ok) expect(forbidden.code).toBe("change.role.forbidden");
  });

  test("TC-06 unknown phase, empty, over-bound, bare-directory and stored-invalid-title forms refuse whole", async () => {
    const target = createHarness({
      contract: CONTRACT_V1,
      pathIsDirectory: (path) => path === "packages/core/src/dir",
    });
    harness = target;
    const fileHash = target.hash(`${target.folder}/chg-GH-901-contract.yaml`);
    const treeHash = target.treeHash();
    const eventCount = target.events().length;
    const commits = target.commits.length;

    let formIndex = 0;
    const refusalOf = async (text: string): Promise<{ code?: string; summary: string }> => {
      formIndex += 1;
      const path = join(target.root, `path-sync-bad-${String(formIndex)}.yaml`);
      writeFileSync(path, text, "utf8");
      const outcome = await invoke(target, ["path-sync", CHANGE_REF, "--from-file", path], {
        "--from-file": path,
        "--role": "coder",
      });
      const error = outcome.error as
        | { readonly code?: string; readonly summary?: string }
        | undefined;
      return { code: error?.code, summary: String(error?.summary ?? "") };
    };

    const unknown = await refusalOf('phase: "PH-99"\nadd:\n  - packages/core/src/new.ts\n');
    expect(unknown.code).toBe("change.ref.unresolved");
    expect(unknown.summary).toContain("PH-99");
    expect(unknown.summary).toContain("PH-01");

    const empty = await refusalOf("{}\n");
    expect(empty.code).toBe("change.schema.invalid");
    expect(empty.summary).toContain("path-sync");

    const overBoundLines = Array.from(
      { length: CONTRACT_PATH_SYNC_MAX_ENTRIES + 1 },
      (_, index) => `  - packages/core/src/extra-${String(index)}.ts`,
    );
    const overBound = await refusalOf(`phase: "PH-01"\nadd:\n${overBoundLines.join("\n")}\n`);
    expect(overBound.code).toBe("change.schema.invalid");
    expect(overBound.summary).toContain(String(CONTRACT_PATH_SYNC_MAX_ENTRIES));

    const directory = await refusalOf('phase: "PH-01"\nadd:\n  - packages/core/src/dir\n');
    expect(directory.code).toBe("change.schema.invalid");
    expect(directory.summary).toContain("trailing slash");

    const directEmpty = await write(target, {
      verb: "path-sync",
      role: "coder",
      idempotencyKey: "idem-07070707070707070707070707070707",
      form: { phase: "PH-01" },
    });
    expect(directEmpty.ok).toBe(false);
    if (!directEmpty.ok) expect(directEmpty.field).toBe("form");

    const directDirectory = await write(target, {
      verb: "path-sync",
      role: "coder",
      idempotencyKey: "idem-08080808080808080808080808080808",
      form: { phase: "PH-01", add: ["packages/core/src/dir"] },
    });
    expect(directDirectory.ok).toBe(false);
    if (!directDirectory.ok) {
      expect(directDirectory.code).toBe("change.schema.invalid");
      expect(directDirectory.field).toMatch(/^work\.phases\[0\]\.paths\[[0-9]+\]\.path$/u);
    }

    expect(target.hash(`${target.folder}/chg-GH-901-contract.yaml`)).toBe(fileHash);
    expect(target.treeHash()).toBe(treeHash);
    expect(target.events()).toHaveLength(eventCount);
    expect(target.commits).toHaveLength(commits);

    // A stored contract whose pre-existing phase title fails the grammar or the
    // derived subject bound is refused at the title field with zero writes.
    const invalidTitles = [
      "Database migration and index cleanup",
      "Deliver a probe that exceeds the fifty seven code unit phase title bound",
    ];
    for (const [index, title] of invalidTitles.entries()) {
      const stored = CONTRACT_V1.replace(
        'title: "Deliver the probe"',
        `title: ${JSON.stringify(title)}`,
      );
      const badTarget = createHarness({ contract: stored });
      const badHash = badTarget.hash(`${badTarget.folder}/chg-GH-901-contract.yaml`);
      const badOutcome = await write(badTarget, {
        verb: "path-sync",
        role: "coder",
        idempotencyKey: `idem-0909090909090909090909090909090${String(index)}`,
        form: { phase: "PH-01", add: ["packages/core/src/new.ts"] },
      });
      expect(badOutcome.ok).toBe(false);
      if (!badOutcome.ok) {
        expect(badOutcome.code).toBe("change.phase.title.invalid");
        expect(badOutcome.field).toBe("work.phases[0].title");
      }
      expect(badTarget.hash(`${badTarget.folder}/chg-GH-901-contract.yaml`)).toBe(badHash);
      expect(badTarget.events()).toHaveLength(0);
      expect(badTarget.commits).toHaveLength(0);
      badTarget.dispose();
    }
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
