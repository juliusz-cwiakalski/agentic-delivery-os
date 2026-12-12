/**
 * TC-09 (AC-03, PROOF-03) — `contract show` carries the delivery metadata in
 * both arms of its machine read.
 *
 * The three delivery-facing header keys — `changeType`, `deliveryRequest` and
 * `squash` — are read from the stored contract and emitted in the full arm
 * (under the 65 536-byte machine bound) and in the truncated arm (beside the
 * counts), so the pull-request path has one typed source of the title and body
 * whatever the contract's size. A contract that declares none of the three
 * stays valid and carries no such member (GH-496; AC-03).
 */
import { describe, expect, test } from "bun:test";
import { parseContractYaml } from "@delivery-os/adapters/file";
import { parseContractDocument } from "@delivery-os/core";
import type { ContractYamlPort } from "@delivery-os/core/contracts";
import type { ContractCommandRuntime } from "../../packages/cli/src/commands/contract";
import { createContractCommandDefinition } from "../../packages/cli/src/commands/contract";

const CHANGE_REF = "GH-903";
const FOLDER = "doc/changes/2026-12/2026-12-04--GH-903--delivery-probe";
const FILE = `${FOLDER}/chg-GH-903-contract.yaml`;

/** The delivered parser, wired with the contract seam the write path composes. */
const yaml: ContractYamlPort = {
  parse: (text) => {
    const parsed = parseContractYaml(text, "repository-committed", "contract");
    return parsed.ok ? { ok: true, value: parsed.facts.values } : { ok: false, reason: "parse" };
  },
};

const pad = (value: number, width: number): string => String(value).padStart(width, "0");

/** The declared delivery metadata this case asserts on both arms. */
const DELIVERY = {
  changeType: "feat",
  deliveryRequest: {
    title: "feat(GH-903): the delivery probe",
    description: "The delivery probe lands with one declared delivery request.",
  },
  squash: {
    commitTitle: "feat(GH-903): the delivery probe",
    commitMessage: "The delivery probe lands with its declared squash message.",
  },
} as const;

/**
 * One stored contract. `delivery` writes the three header keys in their
 * declared position after `kind`; `criteria` sizes the body so one fixture
 * lands under the machine bound and one over it.
 */
const contractText = (options: {
  readonly delivery: boolean;
  readonly criteria: number;
  readonly description?: string;
}): string => {
  const indices = Array.from({ length: options.criteria }, (_, index) => index + 1);
  const statement = (index: number): string =>
    options.criteria > 1
      ? `criterion ${String(index)} holds on the reference tree and carries enough repeated words to make the machine render exceed its declared bound ${"the reference tree holds ".repeat(6)}`
      : `criterion ${String(index)} holds`;
  return [
    'schemaVersion: "change.contract.v1"',
    `changeRef: "${CHANGE_REF}"`,
    "revision: 1",
    'generatedBy: "contract set@0.1.0"',
    'title: "the delivery probe"',
    'kind: "feature"',
    ...(options.delivery
      ? [
          `changeType: "${DELIVERY.changeType}"`,
          "deliveryRequest:",
          `  title: ${JSON.stringify(DELIVERY.deliveryRequest.title)}`,
          `  description: ${JSON.stringify(options.description ?? DELIVERY.deliveryRequest.description)}`,
          "squash:",
          `  commitTitle: ${JSON.stringify(DELIVERY.squash.commitTitle)}`,
          `  commitMessage: ${JSON.stringify(DELIVERY.squash.commitMessage)}`,
        ]
      : []),
    "goal:",
    '  statement: "the delivery probe"',
    "  docs: none",
    "  scope:",
    '    in: ["the delivery probe"]',
    "  nonGoals: []",
    "criteria:",
    ...indices.map(
      (index) =>
        `  - {id: "AC-${pad(index, 3)}", type: "example", statement: ${JSON.stringify(statement(index))}}`,
    ),
    "facts: []",
    "decisions: {taken: [], openQuestions: []}",
    "proofs: {obligations: [], tests: []}",
    "work:",
    "  phases:",
    '    - {id: "PH-01", title: "deliver the probe", goal: "the probe lands", criteria: ["AC-001"], paths: ["packages/core/src/index.ts"], dependsOn: [], verify: [], steps: [], handover: {required: false, nextInputs: []}}',
    "flags: {active: [], removed: [], risks: []}",
    "",
  ].join("\n");
};

/** The runtime a case injects: one parsed document, no history, no write. */
const runtimeOf = (text: string): ContractCommandRuntime => {
  const parsed = parseContractDocument(text, yaml);
  if (!parsed.ok) throw new Error(`the fixture does not parse: ${JSON.stringify(parsed.failures)}`);
  return {
    readFile: () => undefined,
    yaml,
    read: (ref) => ({ ok: true, ref, folder: FOLDER, file: FILE, text, document: parsed.document }),
    history: () => [],
    apply: async () => {
      throw new Error("contract show must never write");
    },
    generatedBy: "contract set@0.1.0",
    formPath: () => `${process.cwd()}/.ai/local/contracts/${CHANGE_REF}-form.yaml`,
    writeForm: () => true,
  };
};

const show = async (text: string): Promise<Record<string, unknown>> => {
  const definition = createContractCommandDefinition(runtimeOf(text));
  const outcome = (await definition.handler({
    command: "contract",
    positionals: ["show", CHANGE_REF],
    flags: {},
    argv: ["contract", "show", CHANGE_REF],
    brand: { binaryName: "jaiship" },
  } as never)) as { readonly data: Record<string, unknown> };
  return outcome.data;
};

describe("TC-09 both arms of the contract read carry the delivery metadata", () => {
  test("the full arm carries changeType, deliveryRequest and squash", async () => {
    const data = await show(contractText({ delivery: true, criteria: 1 }));

    expect(data.arm).toBe("contract");
    expect(data.truncated).toBeUndefined();
    expect(data.changeType).toBe(DELIVERY.changeType);
    expect(data.deliveryRequest).toEqual(DELIVERY.deliveryRequest);
    expect(data.squash).toEqual(DELIVERY.squash);
    // The full arm still carries every section body.
    expect(Array.isArray((data.sections as Record<string, unknown>).criteria)).toBe(true);
  });

  test("the truncated arm carries the three values beside the counts", async () => {
    const data = await show(contractText({ delivery: true, criteria: 700 }));

    expect(data.arm).toBe("contract");
    expect(data.truncated).toMatchObject({ reason: "machine-output-bound", maxBytes: 65_536 });
    // The three values survive the machine bound, beside the omitted-section counts.
    const sections = data.sections as Record<string, unknown>;
    expect(sections.counts).toBeDefined();
    expect(Array.isArray(sections.omitted)).toBe(true);
    expect(data.changeType).toBe(DELIVERY.changeType);
    expect(data.deliveryRequest).toEqual(DELIVERY.deliveryRequest);
    expect(data.squash).toEqual(DELIVERY.squash);
    expect(sections.criteria).toBeUndefined();
  });

  test("a maximal description survives the truncated arm inside the bound", async () => {
    const description = "x".repeat(16_384);
    const data = await show(contractText({ delivery: true, criteria: 700, description }));

    expect(data.truncated).toMatchObject({ reason: "machine-output-bound", maxBytes: 65_536 });
    // The declared value survives byte-identically and the truncated arm's own
    // measured envelope (including the reserve) stays inside the bound.
    expect((data.deliveryRequest as { readonly description: string }).description).toBe(
      description,
    );
    const totalBytes = (data.truncated as { readonly totalBytes: number }).totalBytes;
    expect(totalBytes).toBeLessThanOrEqual(65_536);
    const emitted = new TextEncoder().encode(JSON.stringify({ data }, null, 2)).length;
    expect(emitted).toBeLessThanOrEqual(65_536);
  });

  test("a contract without the three keys stays valid and carries them absent", async () => {
    const text = contractText({ delivery: false, criteria: 1 });
    const parsed = parseContractDocument(text, yaml);
    expect(parsed.ok).toBe(true);

    const data = await show(text);
    expect(data.arm).toBe("contract");
    expect(data.sections).toBeDefined();
    expect(data).not.toHaveProperty("changeType");
    expect(data).not.toHaveProperty("deliveryRequest");
    expect(data).not.toHaveProperty("squash");
  });
});
