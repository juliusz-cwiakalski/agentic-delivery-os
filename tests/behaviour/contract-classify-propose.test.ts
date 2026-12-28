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
  readonly mapReadable?: boolean;
  readonly delivered?: readonly {
    readonly changeRef: string;
    readonly flags: readonly ContractFlag[];
    readonly declaredPaths: readonly string[];
  }[];
  readonly coverage?: readonly {
    readonly path: string;
    readonly coveredLines: number;
    readonly totalLines: number;
  }[];
};

const runtimeWith = (harness: Harness, options: ProposalOptions = {}): ContractCommandRuntime => ({
  ...harness.command,
  proposal: {
    surfaceMap: async () =>
      options.mapReadable === false
        ? { ok: false as const, detail: "the surface map is unreadable" }
        : {
            ok: true as const,
            map: options.map ?? MAP,
            source: "injected" as const,
          },
    deliveredChanges: async (_currentRef) => options.delivered ?? [],
    coverage: async (_touchedPaths) => options.coverage ?? [],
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

  test("a coverage-sourced proposal survives beside a path-sourced one for the same flag", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const paths = "packages/core/src/state/projection.ts,packages/core/src/contracts/flag.ts";
    const data = await invokeOver(
      runtimeWith(target, {
        // A blanket thin-coverage pattern matches both selected paths, and the
        // coverage run puts one of them below the declared threshold. The
        // coverage fact is reported beside the path fact, never dropped.
        coverage: [
          { path: "packages/core/src/state/projection.ts", coveredLines: 4, totalLines: 10 },
        ],
      }),
      ["classify", CHANGE_REF, "--paths", paths],
      { "--paths": paths },
    );

    const proposals = data.proposals as readonly { flag: string; source: string; fact: string }[];
    const pathThin = proposals.find(
      (proposal) => proposal.flag === "thin-coverage" && proposal.source === "path",
    );
    const coverageThin = proposals.find(
      (proposal) => proposal.flag === "thin-coverage" && proposal.source === "coverage",
    );
    expect(pathThin?.fact).toContain("thin-coverage pattern");
    expect(coverageThin?.fact).toContain("packages/core/src/state/projection.ts coverage 40%");
    // Both facts are present; the coverage source is not collapsed into the path source.
    expect(
      proposals.filter(
        (proposal) => proposal.flag === "thin-coverage" && proposal.source === "coverage",
      ),
    ).toHaveLength(1);
  });
});

describe("GH-553 proposal role commands and CLI guidance (TC-04, TC-05)", () => {
  test("each proposal names the role that may confirm it and the propose read writes nothing", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const before = target.readContractFile();
    const treeBefore = target.treeHash();
    const paths =
      ".jaiship/config.yaml,packages/core/src/state/projection.ts,packages/core/src/contracts/flag.ts";

    const data = await invokeOver(runtimeWith(target), ["classify", CHANGE_REF, "--paths", paths], {
      "--paths": paths,
    });

    expect(data.arm).toBe("contract-propose");
    expect(data.mapReadable).toBe(true);
    const proposals = data.proposals as readonly {
      flag: string;
      nextCommand: string;
      correctionCommand: string;
    }[];

    for (const flag of ["data", "protected-path"]) {
      const ownerProposal = proposals.find((proposal) => proposal.flag === flag);
      expect(ownerProposal).toBeDefined();
      expect(ownerProposal?.nextCommand).toBe(
        `contract classify ${CHANGE_REF} --confirm ${flag} --role owner`,
      );
      expect(ownerProposal?.correctionCommand).toContain(`--remove ${flag}`);
      expect(ownerProposal?.correctionCommand).toContain("--role owner");
      expect(ownerProposal?.correctionCommand).toContain("owner answer");
      expect(ownerProposal?.correctionCommand).not.toContain("VFACT-");
    }

    for (const flag of ["contract", "thin-coverage"]) {
      const pmProposal = proposals.find((proposal) => proposal.flag === flag);
      expect(pmProposal).toBeDefined();
      expect(pmProposal?.nextCommand).toBe(
        `contract classify ${CHANGE_REF} --confirm ${flag} --role pm`,
      );
      expect(pmProposal?.correctionCommand).toContain(`--remove ${flag}`);
      expect(pmProposal?.correctionCommand).toContain("--role pm");
      expect(pmProposal?.correctionCommand).toContain("VFACT-");
    }

    expect(target.events()).toHaveLength(0);
    expect(target.commits).toHaveLength(0);
    expect(target.readContractFile()).toBe(before);
    expect(target.treeHash()).toBe(treeBefore);
  });

  test("the unreadable-map fallback and missing-role guidance name both roles and write nothing", async () => {
    const target = createHarness({ contract: CONTRACT_V1 });
    harness = target;
    const before = target.readContractFile();
    const paths = "packages/core/src/index.ts";

    const pending = await invokeOver(
      runtimeWith(target, { mapReadable: false }),
      ["classify", CHANGE_REF, "--paths", paths],
      { "--paths": paths },
    );
    expect(pending.arm).toBe("contract-propose");
    expect(pending.mapReadable).toBe(false);
    expect(pending.proposals).toEqual([]);
    const fallback = String(pending.nextCommand);
    expect(fallback).toContain(
      `contract classify ${CHANGE_REF} --confirm <flag> --role <pm|owner>`,
    );
    expect(fallback).not.toContain("--role pm");
    expect(target.events()).toHaveLength(0);
    expect(target.commits).toHaveLength(0);
    expect(target.readContractFile()).toBe(before);

    const missing = await invokeOver(
      runtimeWith(target),
      ["classify", CHANGE_REF, "--confirm", "contract"],
      { "--confirm": "contract" },
    );
    const error = missing.error as
      | { readonly code?: unknown; readonly summary?: unknown }
      | undefined;
    expect(error?.code).toBe("change.schema.invalid");
    const summary = String(error?.summary);
    expect(summary).toContain("--role <pm|owner>");
    expect(summary).not.toContain("--role pm");
    expect(target.events()).toHaveLength(0);
    expect(target.commits).toHaveLength(0);
    expect(target.readContractFile()).toBe(before);
  });
});
