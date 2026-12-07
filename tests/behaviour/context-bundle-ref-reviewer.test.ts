/**
 * TC-21 (AC-21, PROOF-21): a reviewer outside a lane is served its bundle with an
 * explicit `--ref` from a plain checkout and writes no contract byte.
 */
import { describe, expect, test } from "bun:test";
import {
  CONTEXT_BUNDLE_MANDATORY_SECTIONS,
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
  revision: 9,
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

const reads: string[] = [];
const records: ReadTelemetryRecord[] = [];
const runtime: ContextCommandRuntime = {
  read: (ref) => {
    reads.push(ref);
    return { ok: true, ref, folder: "folder", file: "file", text: "", document };
  },
  nowIso: () => "2026-12-07T00:00:00.000Z",
  appendRead: (record) => {
    records.push(record);
    return { ok: true };
  },
};

describe("TC-21 a reviewer reads through the tool with --ref", () => {
  test("the reviewer bundle is served for the explicit ref and no contract write exists", async () => {
    reads.length = 0;
    records.length = 0;
    const definition = createContextCommandDefinition(runtime);
    const result = (await Promise.resolve(
      definition.handler({
        command: "context",
        flags: { "--for": "reviewer", "--ref": "GH-436" },
        argv: [],
        positionals: ["bundle"],
      } as never),
    )) as Record<string, unknown>;
    const data = result.data as Record<string, unknown>;
    expect(data.ref).toBe("GH-436");
    const bundle = data.bundle as { header: Record<string, unknown>; sections: readonly string[] };
    expect(bundle.header.role).toBe("reviewer");
    for (const section of CONTEXT_BUNDLE_MANDATORY_SECTIONS.reviewer) {
      expect(bundle.sections).toContain(section);
    }
    expect(reads).toEqual(["GH-436"]);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ kind: "bundle", role: "reviewer" });
    // The runtime carries no contract-write surface: a reviewer never edits.
    expect(Object.keys(runtime)).not.toContain("apply");
    expect(Object.keys(runtime)).not.toContain("write");
  });
});
