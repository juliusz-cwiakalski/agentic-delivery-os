/**
 * TC-09 (GH-437, AC-09) — the mutation runs in a copy, applies the declared
 * fault set, runs the obligation under the command policy and records exactly
 * one host-local result, while the source tree, the contract and the capsule
 * stay byte-identical.
 *
 * The suite drives the shipped command definition over the real host adapter:
 * the tree is copied under a scratch temporary root, the fault is applied inside
 * the copy, the delivered command policy decides the cited vector and the one
 * JSONL record lands under a scratch state root. A spawn spy proves the command
 * ran inside the copy (and saw the fault) and never against the source.
 */
import { afterAll, describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { parseDocument } from "yaml";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { decideCommandPolicy } from "../../packages/core/src/domain/command-policy";
import type {
  ContractDocument,
  ContractYamlPort,
  ObligationPolicyPort,
} from "../../packages/core/src/contracts/index";
import { FALLBACK_INVOCATION_CODE } from "../../packages/core/src/contracts/index";
import {
  createNodeMutationStore,
  createNodeMutationTree,
  createMutationPolicyRunner,
  readMutationFaultSet,
} from "../../packages/adapters/src/host/mutation-runner";
import { createObligationPolicyRunner } from "../../packages/adapters/src/host/obligation-runner";
import {
  createObligationCommandDefinition,
  type ObligationCommandRuntime,
} from "../../packages/cli/src/commands/obligation";
import { parseMutationFaultSet } from "../../packages/core/src/domain/obligation-mutate";

const ROOT = process.cwd();
const TMP = join(ROOT, "tmp", "tmpdir");
const FIXED_NOW = "2026-12-10T05:00:00.000Z";

const port: ContractYamlPort = {
  parse: (text) => {
    const document = parseDocument(text, { schema: "core", uniqueKeys: true, prettyErrors: false });
    if (document.errors.length > 0) return { ok: false, reason: "parse" };
    return { ok: true, value: document.toJS() };
  },
};

const CONTRACT = `schemaVersion: "change.contract.v1"
changeRef: "GH-999"
revision: 1
generatedBy: "contract set@0.1.0"
title: "Fixture mutation contract"
kind: "feature"
goal:
  statement: "The fixture is a valid stored contract."
  docs: none
  scope: { in: ["One fixture."], interfaces: [] }
  nonGoals: []
criteria:
  - { id: "AC-01", type: "example", statement: "The fixture parses." }
facts: []
decisions: { taken: [], openQuestions: [] }
proofs:
  obligations:
    - id: PROOF-01
      criterion: AC-01
      establishes: "The mutation runs the obligation."
      observable: "The result record."
      predicate: "The fault is applied and the command runs in a copy."
      method: command
      notProven: "That the fault set is complete."
      command: {cite: gate}
      expectedOnBase: red
      requiredForMerge: true
  tests: []
work:
  commands:
    - name: gate
      spec: { argv: ["bun", "test", "src/value.test.ts"], cwd: ".", origin: tool }
  phases:
    - id: PH-01
      title: "Prove the fixture"
      goal: "One phase."
      criteria: ["AC-01"]
      paths: ["src/value.ts"]
      steps:
        - { id: PH-01-S01, action: "First step.", verify: [{cite: gate}] }
      verify: [{cite: gate}]
      dependsOn: []
      handover: { required: false, nextInputs: [] }
flags: { active: [], removed: [], risks: [] }
`;

const documentOf = (): ContractDocument => {
  const parsed = parseContractDocument(CONTRACT, port, { milestone: { required: false } });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
  return parsed.document;
};

const FAULT_SET = `name: default
mutations:
  - path: src/value.ts
    find: "return 1"
    replace: "return 2"
`;

type Scratch = {
  readonly root: string;
  readonly source: string;
  readonly state: string;
  readonly temporary: string;
  readonly changeFolder: string;
  readonly contractFile: string;
  readonly eventsFile: string;
  readonly faultSetFile: string;
  readonly spawnCalls: { cwd: string; sawFault: boolean; timeout: number }[];
  dispose(): void;
};

const scratch = (): Scratch => {
  mkdirSync(TMP, { recursive: true });
  const root = mkdtempSync(join(TMP, "gh437-mutate-"));
  const source = join(root, "source");
  const state = join(root, "state");
  const temporary = join(root, "temporary");
  const changeFolder = join(root, "change");
  mkdirSync(join(source, "src"), { recursive: true });
  mkdirSync(join(source, ".jaiship", "mutation"), { recursive: true });
  mkdirSync(state, { recursive: true });
  mkdirSync(temporary, { recursive: true });
  mkdirSync(changeFolder, { recursive: true });
  writeFileSync(join(source, "src", "value.ts"), "export const value = () => {\n  return 1;\n};\n");
  const faultSetFile = join(source, ".jaiship", "mutation", "default.yaml");
  writeFileSync(faultSetFile, FAULT_SET);
  const contractFile = join(changeFolder, "chg-GH-999-contract.yaml");
  writeFileSync(contractFile, CONTRACT);
  const eventsFile = join(changeFolder, "events.jsonl");
  writeFileSync(eventsFile, '{"schemaId":"delivery.capsule.event.v3","sequence":1}\n');
  const spawnCalls: { cwd: string; sawFault: boolean; timeout: number }[] = [];
  return {
    root,
    source,
    state,
    temporary,
    changeFolder,
    contractFile,
    eventsFile,
    faultSetFile,
    spawnCalls,
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
};

const runtimeOf = (facts: Scratch): ObligationCommandRuntime => ({
  read: () => ({ ok: true, ref: "GH-999", document: documentOf() }),
  readFaultSet: (name) =>
    readMutationFaultSet({
      root: facts.source,
      name,
      parse: parseMutationFaultSet,
    }),
  readAllowlist: async () => [["bun", "test"]],
  tree: createNodeMutationTree(),
  policy: createMutationPolicyRunner({
    decide: decideCommandPolicy,
    spawn: async (_file, _args, options) => {
      const text = readFileSync(join(options.cwd, "src", "value.ts"), "utf8");
      facts.spawnCalls.push({
        cwd: options.cwd,
        sawFault: text.includes("return 2"),
        timeout: options.timeout,
      });
      return { stdout: "mutation observed", stderr: "", status: 1, timedOut: false };
    },
    environment: { PATH: "/usr/bin:/bin" },
  }),
  store: (ref) => createNodeMutationStore(facts.state, ref),
  worktreeRoot: facts.source,
  tempRoot: facts.temporary,
  nowIso: () => FIXED_NOW,
  runId: "obligation-mutate-test",
});

const run = async (
  runtime: ObligationCommandRuntime,
  argv: readonly string[],
  flags: Record<string, string>,
): Promise<Record<string, unknown>> => {
  const definition = createObligationCommandDefinition(runtime);
  return (await definition.handler({
    command: "obligation",
    flags,
    argv: [],
    positionals: [...argv],
    brand: { binaryName: "jaiship", workingName: "jaiship" } as never,
  })) as Record<string, unknown>;
};

const dataOf = (result: Record<string, unknown>): Record<string, unknown> =>
  (result.data ?? {}) as Record<string, unknown>;

const errorOf = (
  result: Record<string, unknown>,
): { readonly code?: string; readonly summary?: string } | undefined =>
  result.error as { readonly code?: string; readonly summary?: string } | undefined;

afterAll(() => {
  // Every scratch root removes itself; the shared TMP anchor stays.
});

describe("TC-09 the mutation runs in a copy and leaves the source unchanged", () => {
  test("the fault is applied in the copy, the obligation runs there and one host-local result is recorded and printed", async () => {
    const facts = scratch();
    try {
      const sourceBytes = readFileSync(join(facts.source, "src", "value.ts"), "utf8");
      const contractBytes = readFileSync(facts.contractFile, "utf8");
      const eventsBytes = readFileSync(facts.eventsFile, "utf8");
      const runtime = runtimeOf(facts);

      const result = await run(runtime, ["mutate", "GH-999"], {
        "--id": "PROOF-01",
        "--fault-set": "default",
        "--role": "reviewer",
      });
      expect(errorOf(result)).toBeUndefined();
      const data = dataOf(result);
      expect(data.status).toBe("killed");
      expect(data.obligationId).toBe("PROOF-01");
      expect(data.faultSet).toBe("default");
      expect(data.criterion).toBe("AC-01");
      expect(data.occurredAt).toBe(FIXED_NOW);
      expect(String(data.resultPath)).toContain("mutation-results.jsonl");
      const definition = createObligationCommandDefinition(runtime);
      const printed = definition.humanText?.(data, { binaryName: "jaiship" } as never);
      expect(printed).toContain("status: killed");
      expect(printed).toContain("fault set: default");
      expect(printed).toContain("bun test src/value.test.ts");
      expect(printed).toContain(String(data.resultPath));

      // One record, and it is the printed one.
      const store = createNodeMutationStore(facts.state, "GH-999");
      const read = store.read();
      expect(read.ok).toBe(true);
      if (read.ok) {
        expect(read.records).toHaveLength(1);
        expect(read.records[0]?.obligationId).toBe("PROOF-01");
        expect(read.records[0]?.status).toBe("killed");
        expect(read.records[0]?.faultSet).toBe("default");
      }
      expect(data.humanText as string | undefined).toBeUndefined();

      // The command ran inside the copy, saw the fault, and never the source.
      expect(facts.spawnCalls).toHaveLength(1);
      expect(facts.spawnCalls[0]?.sawFault).toBe(true);
      expect(facts.spawnCalls[0]?.cwd.startsWith(facts.temporary)).toBe(true);
      expect(facts.spawnCalls[0]?.cwd.startsWith(facts.source)).toBe(false);

      // Source, contract and capsule bytes are untouched; the copy is removed.
      expect(readFileSync(join(facts.source, "src", "value.ts"), "utf8")).toBe(sourceBytes);
      expect(readFileSync(facts.contractFile, "utf8")).toBe(contractBytes);
      expect(readFileSync(facts.eventsFile, "utf8")).toBe(eventsBytes);
      const leftovers = existsSync(facts.temporary)
        ? readdirSync(facts.temporary).filter((entry) => entry.startsWith("obligation-mutate-"))
        : [];
      expect(leftovers).toEqual([]);
    } finally {
      facts.dispose();
    }
  });

  test("a surviving mutation is recorded as survived", async () => {
    const facts = scratch();
    try {
      const runtime: ObligationCommandRuntime = {
        ...runtimeOf(facts),
        policy: createMutationPolicyRunner({
          decide: decideCommandPolicy,
          spawn: async () => ({
            stdout: "the fault is invisible",
            stderr: "",
            status: 0,
            timedOut: false,
          }),
          environment: { PATH: "/usr/bin:/bin" },
        }),
      };
      const result = await run(runtime, ["mutate", "GH-999"], {
        "--id": "PROOF-01",
        "--role": "reviewer",
      });
      expect(errorOf(result)).toBeUndefined();
      expect(dataOf(result).status).toBe("survived");
      const read = createNodeMutationStore(facts.state, "GH-999").read();
      expect(read.ok && read.records).toHaveLength(1);
    } finally {
      facts.dispose();
    }
  });
});

describe("TC-09 the delivered refusals run nothing", () => {
  test("a missing --id and an unknown obligation refuse with their identities", async () => {
    const facts = scratch();
    try {
      const runtime = runtimeOf(facts);
      const missing = await run(runtime, ["mutate", "GH-999"], { "--role": "reviewer" });
      expect(errorOf(missing)?.code).toBe(FALLBACK_INVOCATION_CODE);

      const unknown = await run(runtime, ["mutate", "GH-999"], {
        "--id": "PROOF-99",
        "--role": "reviewer",
      });
      expect(errorOf(unknown)?.code).toBe("change.ref.unresolved");
      expect(facts.spawnCalls).toHaveLength(0);
    } finally {
      facts.dispose();
    }
  });

  test("a fault set outside .jaiship/mutation and an off-allowlist command refuse with change.command.not-allowed", async () => {
    const facts = scratch();
    try {
      const outOfDirectory = await run(runtimeOf(facts), ["mutate", "GH-999"], {
        "--id": "PROOF-01",
        "--fault-set": "../../etc/passwd",
        "--role": "reviewer",
      });
      expect(errorOf(outOfDirectory)?.code).toBe("change.command.not-allowed");

      const offAllowlist = await run(
        { ...runtimeOf(facts), readAllowlist: async () => [["pnpm", "check"]] },
        ["mutate", "GH-999"],
        { "--id": "PROOF-01", "--role": "reviewer" },
      );
      expect(errorOf(offAllowlist)?.code).toBe("change.command.not-allowed");
      expect(facts.spawnCalls).toHaveLength(0);
      expect(createNodeMutationStore(facts.state, "GH-999").read()).toMatchObject({
        ok: true,
        records: [],
      });
    } finally {
      facts.dispose();
    }
  });
});

describe("GH-669 obligation mutate forwards the resolved command timeoutMs and keeps 120000 default", () => {
  const timedDocument = (): ContractDocument => {
    const text = CONTRACT.replace(
      '      spec: { argv: ["bun", "test", "src/value.test.ts"], cwd: ".", origin: tool }',
      '      spec: { argv: ["bun", "test", "src/value.test.ts"], cwd: ".", origin: tool, timeoutMs: 777 }',
    );
    const parsed = parseContractDocument(text, port, { milestone: { required: false } });
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
    return parsed.document;
  };

  const runnerWith = (facts: Scratch): ObligationPolicyPort =>
    createObligationPolicyRunner({
      decide: decideCommandPolicy,
      spawn: async (_file, _args, options) => {
        const text = readFileSync(join(options.cwd, "src", "value.ts"), "utf8");
        facts.spawnCalls.push({
          cwd: options.cwd,
          sawFault: text.includes("return 2"),
          timeout: options.timeout,
        });
        return { stdout: "mutation observed", stderr: "", status: 1, timedOut: false };
      },
      environment: { PATH: "/usr/bin:/bin" },
    });

  test("a declared timeout reaches the spawn seam and absent keeps 120000 without policy widening", async () => {
    const declared = scratch();
    try {
      const runtime: ObligationCommandRuntime = {
        ...runtimeOf(declared),
        read: () => ({ ok: true, ref: "GH-999", document: timedDocument() }),
        policy: runnerWith(declared),
      };
      const result = await run(runtime, ["mutate", "GH-999"], {
        "--id": "PROOF-01",
        "--fault-set": "default",
        "--role": "reviewer",
      });
      expect(errorOf(result)).toBeUndefined();
      expect(declared.spawnCalls).toHaveLength(1);
      expect(declared.spawnCalls[0]?.timeout).toBe(777);
      expect(declared.spawnCalls[0]?.sawFault).toBe(true);
      expect(declared.spawnCalls[0]?.cwd.startsWith(declared.temporary)).toBe(true);
    } finally {
      declared.dispose();
    }

    const absent = scratch();
    try {
      const runtime: ObligationCommandRuntime = {
        ...runtimeOf(absent),
        policy: runnerWith(absent),
      };
      const result = await run(runtime, ["mutate", "GH-999"], {
        "--id": "PROOF-01",
        "--fault-set": "default",
        "--role": "reviewer",
      });
      expect(errorOf(result)).toBeUndefined();
      expect(absent.spawnCalls).toHaveLength(1);
      expect(absent.spawnCalls[0]?.timeout).toBe(120_000);
    } finally {
      absent.dispose();
    }

    const refused = scratch();
    try {
      const runtime: ObligationCommandRuntime = {
        ...runtimeOf(refused),
        read: () => ({ ok: true, ref: "GH-999", document: timedDocument() }),
        readAllowlist: async () => [["pnpm", "check"]],
        policy: runnerWith(refused),
      };
      const result = await run(runtime, ["mutate", "GH-999"], {
        "--id": "PROOF-01",
        "--fault-set": "default",
        "--role": "reviewer",
      });
      expect(errorOf(result)?.code).toBe("change.command.not-allowed");
      expect(refused.spawnCalls).toHaveLength(0);
    } finally {
      refused.dispose();
    }
  });
});
