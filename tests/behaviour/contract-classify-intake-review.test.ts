/**
 * TC-15 — the same stateless propose read serves intake from `--paths` and
 * review from the change's diff at the merge base, names each flag with its path
 * source, writes nothing, and reports a mapped path the contract does not flag
 * as an escalation input (GH-437 PH-02; AC-15, PROOF-15, DEC-03, DEC-04).
 */
import { afterEach, describe, expect, test } from "bun:test";
import type { SurfaceMap } from "@delivery-os/core";
import type { ContractCommandRuntime } from "../../packages/cli/src/commands/contract";
import { createContractCommandDefinition } from "../../packages/cli/src/commands/contract";
import {
  CHANGE_REF,
  CONTRACT_V1,
  createHarness,
  type Harness,
} from "../fixtures/contract/write/harness";

const MAP: SurfaceMap = {
  schemaVersion: "delivery.surface-map.v1",
  flags: {
    data: ["packages/core/src/state/**"],
    contract: ["packages/core/src/contracts/**"],
    "thin-coverage": ["packages/**/src/**"],
  },
  protected: [".jaiship/config.yaml"],
  thinCoverageBelow: 0.6,
};

const runtimeWith = (
  harness: Harness,
  reviewChangedPaths: (() => Promise<readonly string[] | undefined>) | undefined,
): ContractCommandRuntime => ({
  ...harness.command,
  proposal: {
    surfaceMap: async () => ({ ok: true as const, map: MAP, source: "injected" as const }),
    deliveredChanges: async (_currentRef) => [],
    ...(reviewChangedPaths === undefined ? {} : { reviewChangedPaths }),
  },
});

const invokeOver = async (
  runtime: ContractCommandRuntime,
  argv: readonly string[],
  flags: Readonly<Record<string, string | true>>,
): Promise<Record<string, unknown>> => {
  const definition = createContractCommandDefinition(runtime);
  const outcome = (await definition.handler({
    command: "contract",
    positionals: argv,
    flags,
    argv: ["contract", ...argv],
    brand: { binaryName: "jaiship" },
  } as never)) as Record<string, unknown>;
  return "data" in outcome ? (outcome.data as Record<string, unknown>) : outcome;
};

type Proposal = {
  readonly flag: string;
  readonly source: string;
  readonly fact: string;
  readonly path?: string;
};

let harness: Harness | undefined;
afterEach(() => {
  harness?.dispose();
  harness = undefined;
});

describe("TC-15 the propose read names the same flags at intake and at review", () => {
  test("intake reads the ticket's named paths from --paths and writes nothing", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const before = target.readContractFile();
    const treeBefore = target.treeHash();

    const data = await invokeOver(
      runtimeWith(target, undefined),
      ["classify", CHANGE_REF, "--paths", "packages/core/src/state/projection.ts"],
      { "--paths": "packages/core/src/state/projection.ts" },
    );
    expect(data.arm).toBe("contract-propose");
    expect(data.pathSource).toBe("paths");
    expect(data.paths).toEqual(["packages/core/src/state/projection.ts"]);
    const proposals = data.proposals as readonly Proposal[];
    const proposal = proposals.find((entry) => entry.flag === "data");
    expect(proposal?.source).toBe("path");
    expect(proposal?.path).toBe("packages/core/src/state/projection.ts");
    expect(target.events()).toHaveLength(0);
    expect(target.commits).toHaveLength(0);
    expect(target.readContractFile()).toBe(before);
    expect(target.treeHash()).toBe(treeBefore);
  });

  test("review reads the change's diff with no --paths and reports an unflagged mapped path", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const before = target.readContractFile();

    const data = await invokeOver(
      runtimeWith(target, async () => ["packages/core/src/state/projection.ts"]),
      ["classify", CHANGE_REF],
      {},
    );
    expect(data.arm).toBe("contract-propose");
    expect(data.pathSource).toBe("diff");
    expect(data.paths).toEqual(["packages/core/src/state/projection.ts"]);
    const proposals = data.proposals as readonly Proposal[];
    expect(proposals.some((entry) => entry.flag === "data" && entry.source === "path")).toBe(true);
    // The stored contract carries no flag, so the mapped path is an escalation
    // input for the review read.
    const escalations = data.escalationInputs as readonly Proposal[];
    expect(escalations.map((entry) => entry.flag)).toContain("data");
    expect(escalations.every((entry) => entry.source === "path")).toBe(true);
    expect(target.events()).toHaveLength(0);
    expect(target.commits).toHaveLength(0);
    expect(target.readContractFile()).toBe(before);
  });
});
