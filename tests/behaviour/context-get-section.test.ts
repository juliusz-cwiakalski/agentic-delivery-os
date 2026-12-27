/**
 * TC-05 (AC-05, PROOF-05): one section is served on demand and one host-local
 * record names the role, the phase, the section and the reason.
 */
import { describe, expect, test } from "bun:test";
import {
  type ContextCommandRuntime,
  createContextCommandDefinition,
} from "../../packages/cli/src/commands/context";
import {
  renderContextBundleText,
  renderContextScopesText,
} from "../../packages/cli/src/output/context-text";
import {
  CONTEXT_BUNDLE_ROLES,
  type ContractDocument,
  type ReadTelemetryRecord,
} from "../../packages/core/src/contracts/index";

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
  scopes: (_ref, changeFolder) => ({
    workstation: "/host/.jaiship-state",
    repositoryShared: "/host/.jaiship-state/projects/clone-key/local",
    changeLocal: `${changeFolder}/.local`,
  }),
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

describe("GH-528 TC-03 context scopes serves the three resolved local-state scopes", () => {
  test("the data arm carries arm, ref and the three scopes resolved from the change folder", async () => {
    records.length = 0;
    const result = await invoke({}, ["scopes", "GH-436"]);
    expect(result.data).toEqual({
      arm: "context",
      ref: "GH-436",
      scopes: {
        workstation: "/host/.jaiship-state",
        repositoryShared: "/host/.jaiship-state/projects/clone-key/local",
        changeLocal: "folder/.local",
      },
    });
    expect(records).toHaveLength(0);
    expect(renderContextScopesText(result.data)).toBe(
      [
        "context scopes GH-436",
        "workstation: /host/.jaiship-state",
        "repositoryShared: /host/.jaiship-state/projects/clone-key/local",
        "changeLocal: folder/.local",
      ].join("\n"),
    );
  });

  test("an invalid ref is the delivered invocation refusal and a missing scopes seam is refused", async () => {
    const invalid = await invoke({}, ["scopes", "not-a-ref"]);
    expect(invalid.error).toBeDefined();
    const noSeamRuntime: ContextCommandRuntime = {
      read: (ref) => ({ ok: true, ref, folder: "folder", file: "file", text: "", document }),
      nowIso: () => "2026-12-07T00:00:00.000Z",
    };
    const definition = createContextCommandDefinition(noSeamRuntime);
    const result = (await Promise.resolve(
      definition.handler({
        command: "context",
        flags: {},
        argv: [],
        positionals: ["scopes", "GH-436"],
      } as never),
    )) as Record<string, unknown>;
    expect(result.error).toBeDefined();
  });
});

describe("GH-567 TC-04 context bundle carries the resolved local-state scopes for every role", () => {
  test("each bundle role receives the runtime scopes with changeLocal under the change folder", async () => {
    records.length = 0;
    for (const role of CONTEXT_BUNDLE_ROLES) {
      const result = await invoke({ "--for": role }, ["bundle", "GH-436"]);
      const data = result.data as Record<string, unknown>;
      const bundle = data.bundle as Record<string, unknown>;
      expect(bundle.scopes, role).toEqual({
        workstation: "/host/.jaiship-state",
        repositoryShared: "/host/.jaiship-state/projects/clone-key/local",
        changeLocal: "folder/.local",
      });
    }
    expect(records).toHaveLength(CONTEXT_BUNDLE_ROLES.length);
  });

  test("the human bundle render prints the three scopes with changeLocal under the change folder", async () => {
    records.length = 0;
    const result = await invoke({ "--for": "coder" }, ["bundle", "GH-436"]);
    const text = renderContextBundleText(result.data);
    expect(text).toBeDefined();
    const lines = (text ?? "").split("\n");
    expect(lines).toContain("scopes:");
    expect(lines).toContain("  workstation: /host/.jaiship-state");
    expect(lines).toContain("  repositoryShared: /host/.jaiship-state/projects/clone-key/local");
    expect(lines).toContain("  changeLocal: folder/.local");
  });

  test("a runtime without scopes omits the field from the bundle and its human render", async () => {
    const noScopesRuntime: ContextCommandRuntime = {
      read: (ref) => ({ ok: true, ref, folder: "folder", file: "file", text: "", document }),
      nowIso: () => "2026-12-07T00:00:00.000Z",
    };
    const definition = createContextCommandDefinition(noScopesRuntime);
    const result = (await Promise.resolve(
      definition.handler({
        command: "context",
        flags: { "--for": "coder" },
        argv: [],
        positionals: ["bundle", "GH-436"],
      } as never),
    )) as Record<string, unknown>;
    const data = result.data as Record<string, unknown>;
    const bundle = data.bundle as Record<string, unknown>;
    expect("scopes" in bundle).toBe(false);
    const text = renderContextBundleText(result.data);
    expect(text).toBeDefined();
    const lines = (text ?? "").split("\n");
    expect(lines).not.toContain("scopes:");
  });
});
