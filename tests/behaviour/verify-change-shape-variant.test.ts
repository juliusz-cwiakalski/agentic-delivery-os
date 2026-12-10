/**
 * TC-16 (AC-16, PROOF-16): when the pm-notes variant is absent the required
 * phase set derives from the contract shape — a light change requires the lite
 * set and omits dor_check, a phased change the full set — and the same ledger
 * shape is reached through verify change, verify gates, the two MCP commands and
 * the two CLI runtime factories.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { nodeRepositoryIo } from "../../packages/adapters/src/repo/index";
import { createVerifyCommandDefinition } from "../../packages/cli/src/commands/verify";
import {
  createVerifyGatesHandler,
  type VerifyGatesCommandRuntime,
} from "../../packages/cli/src/commands/verify-gates";
import {
  createVerifyCommandRuntime,
  createVerifyGatesCommandRuntime,
} from "../../packages/cli/src/edge";
import type { CommandInvocation } from "../../packages/cli/src/index";
import {
  CANONICAL_PHASE_IDS,
  LITE_REQUIRED_PHASES,
  type PmNotesParseOutcome,
  type StateStorePort,
  type WorkflowShape,
} from "../../packages/core/src/contracts/index";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { resolveMergeGateSet } from "../../packages/core/src/domain/merge-gate-set";
import { classifyVerifyDocument } from "../../packages/core/src/domain/verify-change";
import { deriveWorkflowShape } from "../../packages/core/src/domain/workflow-state";
import { runGateReportTool } from "../../packages/mcp/src/commands/gate-report";
import { runVerifyArtifactTool } from "../../packages/mcp/src/commands/verify-artifact";
import { SYNTHETIC_BRAND } from "../golden/helpers";
import { createVerifyState } from "./verify-support";

const ROOT = process.cwd();
const FIXTURES = join(ROOT, "tests/fixtures/verify-change");

type FixtureName = "light-no-variant" | "phased-no-variant";

const fixtureText = (name: FixtureName, file: "contract.yaml" | "pm-notes.yaml"): string =>
  readFileSync(join(FIXTURES, name, file), "utf8");

const contractOf = (name: FixtureName) => {
  const parsed = parseContractDocument(fixtureText(name, "contract.yaml"), {
    parse: (text) => ({ ok: true, value: parse(text) }),
  });
  if (!parsed.ok) throw new Error(`the ${name} contract fixture does not parse`);
  return parsed.document;
};

const shapeOf = (name: FixtureName): WorkflowShape => deriveWorkflowShape(contractOf(name));

const notesOutcome = (name: FixtureName): PmNotesParseOutcome => ({
  ok: true,
  value: parse(fixtureText(name, "pm-notes.yaml")),
});

const emptyRegistry = {
  ok: true as const,
  present: false,
  verifiedEmpty: false,
  transitions: [],
  recordCount: 0,
};

const changeInvocation = (ref: string): CommandInvocation => ({
  command: "verify",
  flags: {},
  argv: [],
  positionals: ["change", ref],
  brand: SYNTHETIC_BRAND,
});

const gatesInvocation = (ref: string): CommandInvocation => ({
  command: "verify",
  flags: {},
  argv: [],
  positionals: ["gates", ref],
  brand: SYNTHETIC_BRAND,
});

/** A battery declaring only the lifecycle gate, so its counts are observable. */
const lifecycleOnlyGateSet = () => {
  const resolved = resolveMergeGateSet(undefined);
  if (!resolved.ok) throw new Error("the shipped gate set does not resolve");
  const batteryEntries = resolved.value.batteryEntries.filter(
    (entry) => entry.id === "lifecycle-finalization",
  );
  return {
    ok: true as const,
    value: { ...resolved.value, batteryEntries, ids: batteryEntries.map((entry) => entry.id) },
  };
};

const lifecycleGateOf = (report: {
  readonly gates: readonly {
    readonly id: string;
    readonly citation: {
      readonly counts: readonly { readonly name: string; readonly value: number }[];
    };
  }[];
}) => {
  const gate = report.gates.find((entry) => entry.id === "lifecycle-finalization");
  if (gate === undefined) throw new Error("the report carries no lifecycle gate");
  const counts = Object.fromEntries(gate.citation.counts.map((count) => [count.name, count.value]));
  return counts;
};

const gatesRuntime = (
  name: FixtureName,
  readShape: (changeRef: string) => WorkflowShape | undefined,
): VerifyGatesCommandRuntime => ({
  readLifecycle: () => ({
    document: {
      ok: true,
      file: join(FIXTURES, name, "pm-notes.yaml"),
      text: fixtureText(name, "pm-notes.yaml"),
      value: parse(fixtureText(name, "pm-notes.yaml")),
    },
    registry: emptyRegistry,
  }),
  readRepository: () => ({ binding: "address-unresolved", head: { detached: true } }),
  readWorkflow: () => ({ outcome: "absent", names: [] }),
  readOpenPullRequests: async () => ({ ok: false, reason: "not-attempted" }),
  readDeliveryRequestDetail: async () => ({ ok: false, reason: "not-attempted" }),
  readCheckRuns: async () => ({ ok: false, reason: "not-attempted" }),
  readWorkItem: async () => ({ ok: false, reason: "not-attempted" }),
  readGateSet: lifecycleOnlyGateSet,
  appendVerification: () => ({ ok: true }),
  nowMs: () => Date.parse("2026-12-01T00:00:00Z"),
  readShape,
});

const gateReportRuntime = (
  name: FixtureName,
  readShape: (ref: string) => WorkflowShape | undefined,
) => ({
  readLifecycle: () => ({
    document: {
      ok: true as const,
      file: join(FIXTURES, name, "pm-notes.yaml"),
      text: fixtureText(name, "pm-notes.yaml"),
      value: parse(fixtureText(name, "pm-notes.yaml")),
    },
    registry: emptyRegistry,
  }),
  readRepository: () => ({ binding: "address-unresolved" as const, head: { detached: true } }),
  readWorkflow: () => ({ outcome: "absent" as const, names: [] }),
  readOpenPullRequests: async () => ({ ok: false as const, reason: "not-attempted" as const }),
  readDeliveryRequestDetail: async () => ({ ok: false as const, reason: "not-attempted" as const }),
  readCheckRuns: async () => ({ ok: false as const, reason: "not-attempted" as const }),
  readWorkItem: async () => ({ ok: false as const, reason: "not-attempted" as const }),
  readShape,
});

describe("TC-16 the required set derives from the shape when the variant is absent", () => {
  test("the fixture pair reads light and phased from its contracts", () => {
    expect(shapeOf("light-no-variant")).toBe("light");
    expect(shapeOf("phased-no-variant")).toBe("phased");
  });

  test("the light fixture requires the lite set and omits dor_check", () => {
    const classified = classifyVerifyDocument(notesOutcome("light-no-variant"), {
      shape: shapeOf("light-no-variant"),
    });
    if (!classified.ok) throw new Error(`the light fixture did not classify: ${classified.code}`);
    expect(classified.variant).toBe("lite");
    expect([...classified.requiredPhases]).toEqual([...LITE_REQUIRED_PHASES]);
    expect(classified.requiredPhases as readonly string[]).not.toContain("dor_check");
  });

  test("the phased fixture requires the full set including dor_check", () => {
    const classified = classifyVerifyDocument(notesOutcome("phased-no-variant"), {
      shape: shapeOf("phased-no-variant"),
    });
    if (!classified.ok) throw new Error(`the phased fixture did not classify: ${classified.code}`);
    expect(classified.variant).toBe("full");
    expect([...classified.requiredPhases]).toEqual([...CANONICAL_PHASE_IDS]);
    expect(classified.requiredPhases as readonly string[]).toContain("dor_check");
  });

  test("an absent shape input keeps the delivered full set", () => {
    const classified = classifyVerifyDocument(notesOutcome("phased-no-variant"));
    if (!classified.ok) throw new Error(`the phased fixture did not classify: ${classified.code}`);
    expect(classified.variant).toBe("full");
  });

  test("a declared variant wins over the shape", () => {
    const declared = {
      ...(parse(fixtureText("phased-no-variant", "pm-notes.yaml")) as Record<string, unknown>),
      variant: "lite",
    };
    const classified = classifyVerifyDocument({ ok: true, value: declared }, { shape: "phased" });
    if (!classified.ok)
      throw new Error(`the declared variant did not classify: ${classified.code}`);
    expect(classified.variant).toBe("lite");
    expect([...classified.requiredPhases]).toEqual([...LITE_REQUIRED_PHASES]);
  });
});

describe("TC-16 the same ledger shape through every call site", () => {
  test("verify change reports the lite set for the light fixture", () => {
    const definition = createVerifyCommandDefinition({
      readPmNotes: () => ({
        ok: true,
        file: join(FIXTURES, "light-no-variant", "pm-notes.yaml"),
        text: fixtureText("light-no-variant", "pm-notes.yaml"),
        value: parse(fixtureText("light-no-variant", "pm-notes.yaml")),
      }),
      readRegistry: () => emptyRegistry,
      readShape: () => shapeOf("light-no-variant"),
    });
    const result = definition.handler(changeInvocation("GH-801")) as {
      readonly data?: {
        readonly variant: string;
        readonly requiredPhases: readonly string[];
        readonly missingPhases: readonly string[];
      };
      readonly error?: unknown;
    };
    expect(result.error).toBeUndefined();
    expect(result.data?.variant).toBe("lite");
    expect([...(result.data?.requiredPhases ?? [])]).toEqual([...LITE_REQUIRED_PHASES]);
    expect(result.data?.missingPhases).toEqual([]);
  });

  test("verify change reports the full set for the phased fixture", () => {
    const definition = createVerifyCommandDefinition({
      readPmNotes: () => ({
        ok: true,
        file: join(FIXTURES, "phased-no-variant", "pm-notes.yaml"),
        text: fixtureText("phased-no-variant", "pm-notes.yaml"),
        value: parse(fixtureText("phased-no-variant", "pm-notes.yaml")),
      }),
      readRegistry: () => emptyRegistry,
      readShape: () => shapeOf("phased-no-variant"),
    });
    const result = definition.handler(changeInvocation("GH-802")) as {
      readonly data?: { readonly variant: string; readonly requiredPhases: readonly string[] };
      readonly error?: unknown;
    };
    expect(result.error).toBeUndefined();
    expect(result.data?.variant).toBe("full");
    expect([...(result.data?.requiredPhases ?? [])]).toEqual([...CANONICAL_PHASE_IDS]);
  });

  test("verify gates requires six phases for the light fixture and eleven for the phased", async () => {
    const light = (await createVerifyGatesHandler(
      gatesRuntime("light-no-variant", () => shapeOf("light-no-variant")),
    )(gatesInvocation("GH-801"))) as {
      readonly data?: Parameters<typeof lifecycleGateOf>[0];
      readonly error?: unknown;
    };
    expect(light.error).toBeUndefined();
    expect(lifecycleGateOf(light.data as Parameters<typeof lifecycleGateOf>[0])).toMatchObject({
      required: LITE_REQUIRED_PHASES.length,
      missing: 0,
    });

    const phased = (await createVerifyGatesHandler(
      gatesRuntime("phased-no-variant", () => shapeOf("phased-no-variant")),
    )(gatesInvocation("GH-802"))) as {
      readonly data?: Parameters<typeof lifecycleGateOf>[0];
      readonly error?: unknown;
    };
    expect(phased.error).toBeUndefined();
    expect(lifecycleGateOf(phased.data as Parameters<typeof lifecycleGateOf>[0])).toMatchObject({
      required: CANONICAL_PHASE_IDS.length,
      missing: 0,
    });
  });

  test("the MCP verify-artifact tool reaches the same ledger shape", () => {
    const result = runVerifyArtifactTool(
      {
        readPmNotes: () => ({
          ok: true,
          file: join(FIXTURES, "light-no-variant", "pm-notes.yaml"),
          text: fixtureText("light-no-variant", "pm-notes.yaml"),
          value: parse(fixtureText("light-no-variant", "pm-notes.yaml")),
        }),
        readRegistry: () => emptyRegistry,
        readShape: () => shapeOf("light-no-variant"),
      },
      "GH-801",
    );
    if (!result.ok) throw new Error(`the tool refused: ${result.error.code}`);
    expect(result.data.variant).toBe("lite");
    expect([...result.data.requiredPhases]).toEqual([...LITE_REQUIRED_PHASES]);
  });

  test("the MCP gate-report tool reaches the same ledger shape", async () => {
    const phased = await runGateReportTool(
      gateReportRuntime("phased-no-variant", () => shapeOf("phased-no-variant")),
      "GH-802",
    );
    if (phased.ok) {
      expect(lifecycleGateOf(phased.data)).toMatchObject({
        required: CANONICAL_PHASE_IDS.length,
        missing: 0,
      });
    } else {
      // The undeclared gates of a bare fixture fail the shared battery; the
      // lifecycle gate's own counts stay in the report's failure summary.
      expect(phased.error.summary).toContain(`required=${String(CANONICAL_PHASE_IDS.length)}`);
      expect(phased.error.summary).toContain("missing=0");
    }
    const light = await runGateReportTool(
      gateReportRuntime("light-no-variant", () => shapeOf("light-no-variant")),
      "GH-801",
    );
    if (light.ok) {
      expect(lifecycleGateOf(light.data)).toMatchObject({
        required: LITE_REQUIRED_PHASES.length,
        missing: 0,
      });
    } else {
      expect(light.error.summary).toContain(`required=${String(LITE_REQUIRED_PHASES.length)}`);
      expect(light.error.summary).toContain("missing=0");
    }
  });

  test("the two CLI runtime factories carry the shape read they are composed with", () => {
    const state = createVerifyState();
    try {
      const readShape = (changeRef: string): WorkflowShape | undefined =>
        changeRef === "GH-801" ? "light" : undefined;
      const verifyRuntime = createVerifyCommandRuntime({
        store: state.store as StateStorePort,
        changesDirectory: join(FIXTURES, "light-no-variant"),
        fs: {
          exists: () => true,
          readText: (path: string) => readFileSync(path, "utf8"),
          listDirectory: () => [],
        },
        readShape,
      });
      expect(verifyRuntime.readShape?.("GH-801")).toBe("light");
      expect(verifyRuntime.readShape?.("GH-802")).toBeUndefined();

      const gates = createVerifyGatesCommandRuntime({
        store: state.store as StateStorePort,
        changesDirectory: join(FIXTURES, "light-no-variant"),
        fs: {
          exists: () => true,
          readText: (path: string) => readFileSync(path, "utf8"),
          listDirectory: () => [],
        },
        repository: { cwd: ROOT, io: nodeRepositoryIo() },
        workflow: { baseDirectory: ROOT, fs: { exists: () => false, readText: () => "" } },
        github: {
          instance: {
            instanceName: "vcs-github",
            systemKind: "vcs",
            baseUrl: "https://api.github.example.com",
            authMethod: {
              mechanism: "credential-reference",
              reference: { referenceName: "read", sourceKey: { style: "literal", name: "TOKEN" } },
            },
          },
          credentials: { resolve: () => ({ ok: true, material: { value: "fixture-token" } }) },
          transport: { send: async () => ({ status: 404, body: {} }) },
        },
        readShape,
      });
      expect(gates.readShape?.("GH-801")).toBe("light");
      expect(gates.readShape?.("GH-802")).toBeUndefined();
    } finally {
      state.cleanup();
    }
  });
});
