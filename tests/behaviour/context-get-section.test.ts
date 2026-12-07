/**
 * TC-05 (AC-05, PROOF-05): one section is served on demand and one host-local
 * record names the role, the phase, the section and the reason.
 */
import { describe, expect, test } from "bun:test";
import {
  type ContractDocument,
  type ReadTelemetryRecord,
} from "../../packages/core/src/contracts/index";
import {
  type ContextCommandRuntime,
  createContextCommandDefinition,
} from "../../packages/cli/src/commands/context";

const document: ContractDocument = {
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
  criteria: [
    { id: "AC-01", type: "example", statement: "the bundle is served" },
    { id: "AC-02", type: "example", statement: "the section is fetched" },
  ],
  facts: [],
  decisions: { taken: [], openQuestions: [] },
  proofs: { obligations: [], tests: [] },
  work: {
    phases: [
      {
        id: "PH-02",
        title: "Build the bundle",
        goal: "serve the bundle",
        criteria: ["AC-01"],
        paths: [],
        steps: [],
        verify: [],
        dependsOn: [],
        handsOver: { required: false, nextInputs: [] },
      },
    ],
    commands: [],
  },
  flags: { active: [], removed: [], risks: [] },
};

const records: ReadTelemetryRecord[] = [];
const runtime: ContextCommandRuntime = {
  read: (ref) => ({ ok: true, ref, folder: "folder", file: "file", text: "", document }),
  nowIso: () => "2026-12-07T00:00:00.000Z",
  appendRead: (record) => {
    records.push(record);
    return { ok: true, path: "read-telemetry.jsonl" };
  },
};

const invoke = async (
  flags: Readonly<Record<string, string>>,
  positionals: readonly string[],
): Promise<Record<string, unknown>> => {
  const definition = createContextCommandDefinition(runtime);
  const result = await Promise.resolve(
    definition.handler({ command: "context", flags, argv: [], positionals } as never),
  );
  return result as Record<string, unknown>;
};

describe("TC-05 context get serves one section and records the fetch", () => {
  test("a criterion is served as a bundle serves it and one record is written", async () => {
    records.length = 0;
    const result = await invoke(
      {
        "--section": "criteria.AC-02",
        "--role": "coder",
        "--phase": "PH-02",
        "--reason": "need it",
      },
      ["get", "GH-436"],
    );
    const data = result.data as Record<string, unknown>;
    expect(data.arm).toBe("context");
    expect(data.section).toBe("criteria.AC-02");
    expect(data.value).toMatchObject({ id: "AC-02", statement: "the section is fetched" });
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      kind: "fetch",
      role: "coder",
      phase: "PH-02",
      section: "criteria.AC-02",
      reason: "need it",
      revision: 7,
    });
    expect(records[0]?.occurredAt).toBe("2026-12-07T00:00:00.000Z");
  });

  test("a whole section is served when no item id is named", async () => {
    records.length = 0;
    const result = await invoke({ "--section": "criteria", "--role": "coder" }, ["get", "GH-436"]);
    const value = (result.data as Record<string, unknown>).value as readonly unknown[];
    expect(value).toHaveLength(2);
  });

  test("an unknown section is a typed refusal and writes no record", async () => {
    records.length = 0;
    const result = await invoke({ "--section": "criteria.AC-99", "--role": "coder" }, [
      "get",
      "GH-436",
    ]);
    expect(result.error).toBeDefined();
    expect(records).toHaveLength(0);
  });
});
