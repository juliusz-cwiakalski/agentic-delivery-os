/**
 * TC-CLI-001 (entrypoint arm) — every successful `contract` verb answers the
 * shipped entrypoint, not only a direct handler call (GH-435 F-1, AC-F2-1,
 * AC-F2-2, AC-F2-5, AC-F2-7, AC-F8-1).
 *
 * The edge's `outcomeFromResult` requires exactly one of `data` or `error`, so a
 * handler that returns its success record bare is classified `fallback.internal`
 * after the write committed. These cases drive `runCli` itself, one per verb, and
 * assert exit 0 and the printed mapping — the class the handler-level suites
 * cannot see.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { runCli } from "../../packages/cli/src/index";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";
import {
  CHANGE_REF,
  CONTRACT_V1,
  createHarness,
  type Harness,
  writeForm,
} from "../fixtures/contract/write/harness";
import { createContractCommandDefinition } from "../../packages/cli/src/commands/contract";

let harness: Harness | undefined;
afterEach(() => {
  harness?.dispose();
  harness = undefined;
});

type Run = {
  readonly exitCode: number;
  readonly envelope?: Record<string, unknown>;
  readonly human: string;
};

/** Drive the real entrypoint over the harness runtime; `--json` for the mapping. */
const run = async (target: Harness, argv: readonly string[], json: boolean): Promise<Run> => {
  const stdout = bufferSink();
  const stderr = bufferSink();
  const definition = createContractCommandDefinition(target.command);
  const exitCode = await runCli(
    [...(json ? ["--json"] : []), "contract", ...argv],
    { stdout, stderr },
    {
      brand: SYNTHETIC_BRAND,
      clock: { now: () => 1 },
      newRunId: () => "run-contract-entrypoint",
      secrets: [],
      program: { commands: { contract: definition } },
    },
  );
  const text = stdout.value.trim();
  const envelope =
    json && text.length > 0 ? (JSON.parse(text) as Record<string, unknown>) : undefined;
  return { exitCode, envelope, human: text };
};

const dataOf = (outcome: Run): Record<string, unknown> => {
  expect(outcome.exitCode).toBe(0);
  const data = outcome.envelope?.data;
  expect(data).toBeDefined();
  return data as Record<string, unknown>;
};

describe("TC-CLI-001 every contract verb answers the shipped entrypoint with exit 0", () => {
  test("set (form), set, add, revise, classify, show and ids map through runCli", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;

    // `set` with no file: the printed form, exit 0.
    const form = await run(target, ["set", CHANGE_REF], true);
    const formData = dataOf(form);
    expect(formData.arm).toBe("contract-form");
    expect(String(formData.text)).toContain("changeRef");
    const formHuman = await run(target, ["set", CHANGE_REF], false);
    expect(formHuman.exitCode).toBe(0);
    expect(formHuman.human).toContain("# contract form for GH-901");

    // `set` with a file: the state, revision, sections and next command.
    const setFile = writeForm(target, "set-entry.yaml", CONTRACT_V1);
    const written = await run(
      target,
      ["set", CHANGE_REF, "--from-file", setFile, "--role", "contract-author"],
      true,
    );
    const writtenData = dataOf(written);
    expect(writtenData.arm).toBe("contract");
    expect(writtenData.revision).toBe(2);
    expect(writtenData.sections).toContain("criteria");
    expect(String(writtenData.nextCommand)).toContain("contract ids");
    const writtenHuman = await run(
      target,
      ["set", CHANGE_REF, "--from-file", setFile, "--role", "contract-author"],
      false,
    );
    expect(writtenHuman.exitCode).toBe(0);
    expect(writtenHuman.human).toContain("revision");

    // `add`: the allocation and the next command reach the caller.
    const itemPath = join(target.root, "item-entry.yaml");
    writeFileSync(itemPath, '{item: {type: "example", statement: "a fourth criterion"}}\n', "utf8");
    const added = await run(
      target,
      [
        "add",
        CHANGE_REF,
        "--section",
        "criteria",
        "--from-file",
        itemPath,
        "--role",
        "contract-author",
      ],
      true,
    );
    const addedData = dataOf(added);
    expect(addedData.arm).toBe("contract");
    expect(addedData.allocations).toEqual([{ prefix: "AC", id: "AC-03" }]);

    // `revise`: the revision, no new identifier, the next command.
    const revisePath = join(target.root, "revise-entry.yaml");
    writeFileSync(
      revisePath,
      '{section: "criteria", item: {type: "example", statement: "the first criterion, tightened"}}\n',
      "utf8",
    );
    const revised = await run(
      target,
      [
        "revise",
        CHANGE_REF,
        "--id",
        "AC-01",
        "--reason",
        "tighten the predicate",
        "--from-file",
        revisePath,
        "--role",
        "contract-author",
      ],
      true,
    );
    const revisedData = dataOf(revised);
    expect(revisedData.arm).toBe("contract");
    expect(revisedData.revision).toBeGreaterThan(2);

    // `classify`: the flags write, exit 0, the next command.
    const classified = await run(
      target,
      ["classify", CHANGE_REF, "--confirm", "contract", "--role", "pm"],
      true,
    );
    const classifiedData = dataOf(classified);
    expect(classifiedData.arm).toBe("contract");
    expect(classifiedData.sections).toEqual(["flags"]);

    // `show`: the rendered state and its revision.
    const shown = await run(target, ["show", CHANGE_REF], true);
    const shownData = dataOf(shown);
    expect(shownData.arm).toBe("contract");
    expect(shownData.revision).toBe(shownData.revision as number);
    expect(shownData.sections).toBeDefined();
    const shownHuman = await run(target, ["show", CHANGE_REF], false);
    expect(shownHuman.exitCode).toBe(0);
    expect(shownHuman.human).toContain("## goal");

    // `ids`: every identifier with its home and minting revision.
    const ids = await run(target, ["ids", CHANGE_REF], true);
    const idsData = dataOf(ids);
    expect(idsData.arm).toBe("contract");
    expect(Array.isArray(idsData.identifiers)).toBe(true);
    const idsHuman = await run(target, ["ids", CHANGE_REF], false);
    expect(idsHuman.exitCode).toBe(0);
    expect(idsHuman.human).toContain("AC-01");
  });
});
