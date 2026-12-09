/**
 * TC-02 — `contract classify` proposes when neither `--confirm` nor `--remove`
 * is given, names each proposal's source, and writes nothing (GH-437 PH-02;
 * AC-02, PROOF-02, DEC-03, DEC-04).
 *
 * The map, the delivered change contracts and the coverage run arrive as
 * injected values, exactly as the production composition supplies them. The
 * case asserts the capsule event count, the commit count and the contract bytes
 * beside the proposal.
 */
import { afterEach, describe, expect, test } from "bun:test";
import type { SurfaceMap } from "@delivery-os/core";
import type { ContractFlag } from "@delivery-os/core/contracts";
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
    contract: ["packages/core/src/contracts/**"],
    data: ["packages/core/src/state/**"],
    "thin-coverage": ["packages/**/src/**"],
    "first-of-a-kind": ["packages/adapters/src/**"],
  },
  protected: [".jaiship/config.yaml"],
  thinCoverageBelow: 0.6,
};

type ProposalOptions = {
  readonly map?: SurfaceMap;
  readonly delivered?: readonly {
    readonly changeRef: string;
    readonly flags: readonly ContractFlag[];
    readonly declaredPaths: readonly string[];
  }[];
};

const runtimeWith = (harness: Harness, options: ProposalOptions = {}): ContractCommandRuntime => ({
  ...harness.command,
  proposal: {
    surfaceMap: async () => ({
      ok: true as const,
      map: options.map ?? MAP,
      source: "injected" as const,
    }),
    deliveredChanges: async (_currentRef) => options.delivered ?? [],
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

let harness: Harness | undefined;
afterEach(() => {
  harness?.dispose();
  harness = undefined;
});

describe("TC-02 contract classify proposes and names its source", () => {
  test("each proposed flag carries its path, history or coverage source and nothing is written", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const before = target.readContractFile();
    const treeBefore = target.treeHash();

    const data = await invokeOver(
      runtimeWith(target, {
        delivered: [
          { changeRef: "GH-901", flags: ["first-of-a-kind"], declaredPaths: ["tests/behaviour"] },
        ],
      }),
      [
        "classify",
        CHANGE_REF,
        "--paths",
        "packages/core/src/state/projection.ts,packages/core/src/contracts/flag.ts",
      ],
      { "--paths": "packages/core/src/state/projection.ts,packages/core/src/contracts/flag.ts" },
    );

    expect(data.arm).toBe("contract-propose");
    expect(data.pathSource).toBe("paths");
    expect(data.mapReadable).toBe(true);
    expect(data.mapSource).toBe("injected");
    const proposals = data.proposals as readonly {
      flag: string;
      source: string;
      fact: string;
      nextCommand: string;
      correctionCommand: string;
    }[];
    const dataProposal = proposals.find((proposal) => proposal.flag === "data");
    expect(dataProposal?.source).toBe("path");
    expect(dataProposal?.fact).toContain("packages/core/src/state/**");
    expect(dataProposal?.nextCommand).toContain("--confirm data");
    expect(dataProposal?.correctionCommand).toContain("--remove data");
    // data is owner-only, so its correction needs the owner's answer; the PM's
    // removable flags name a VFACT- instead.
    expect(dataProposal?.correctionCommand).toContain("owner answer");
    const contractProposal = proposals.find((proposal) => proposal.flag === "contract");
    expect(contractProposal?.correctionCommand).toContain("VFACT-");
    // The protected list proposes protected-path from the same path source.
    expect(proposals.some((proposal) => proposal.flag === "thin-coverage")).toBe(true);
    for (const proposal of proposals) {
      expect(["path", "history", "coverage"]).toContain(proposal.source);
      expect(proposal.fact.length).toBeGreaterThan(0);
    }

    // The proposal is a read: no event, no commit, no contract byte.
    expect(target.events()).toHaveLength(0);
    expect(target.commits).toHaveLength(0);
    expect(target.readContractFile()).toBe(before);
    expect(target.treeHash()).toBe(treeBefore);
  });
});
