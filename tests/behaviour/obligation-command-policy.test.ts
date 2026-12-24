/**
 * TC-09 (GH-438 AC-09) — every obligation run and mutation vector is decided
 * under the delivered T2 command policy with the confined runner: no shell,
 * cwd inside the worktree or copy, credential-free environment, egress denied
 * and allowlist prefix match. An off-allowlist vector is refused
 * change.command.not-allowed with nothing run and the policy decision id in the
 * envelope; the reviewer sees the command, origin and bounded result.
 */
import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { parseDocument } from "yaml";
import { createObligationPolicyRunner } from "../../packages/adapters/src/host/obligation-runner";
import {
  createObligationCommandDefinition,
  type ObligationCommandRuntime,
} from "../../packages/cli/src/commands/obligation";
import type {
  CapsuleProducerRequest,
  ContractDocument,
  ContractYamlPort,
  MutationTreePort,
  ObligationCapsulePort,
  ObligationEvidencePort,
  ObligationEvidencePutRequest,
} from "../../packages/core/src/contracts/index";
import { decideCommandPolicy } from "../../packages/core/src/domain/command-policy";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";

const TMP = join(process.cwd(), "tmp", "tmpdir");
const REF = "GH-999";
const CANDIDATE = "c".repeat(40);
const FIXED_NOW = "2026-12-15T10:00:00.000Z";
const NOW_MS = Date.parse(FIXED_NOW);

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
title: "Fixture command policy contract"
kind: "feature"
goal:
  statement: "The fixture is a valid stored contract."
  docs: none
  scope: { in: ["One fixture."], interfaces: [] }
  nonGoals: []
criteria:
  - { id: "AC-01", type: "example", statement: "The policy criterion parses." }
facts: []
decisions: { taken: [], openQuestions: [] }
proofs:
  obligations:
    - id: PROOF-01
      criterion: AC-01
      establishes: "The command runs under the policy."
      observable: "The policy decision and bounded result."
      predicate: "The allowed vector runs with a literal argv and no secret."
      method: command
      notProven: "That the command is benign."
      command: {cite: gate}
      expectedOnBase: red
      requiredForMerge: true
  tests: []
work:
  commands:
    - name: gate
      spec: { argv: ["bun", "run", "scripts/probe.ts", "$(touch evil.txt)"], cwd: ".", origin: tool }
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

const documentOf = (text = CONTRACT): ContractDocument => {
  const parsed = parseContractDocument(text, port, { milestone: { required: false } });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
  return parsed.document;
};

type ObservedSpawn = {
  readonly file: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly env: Readonly<Record<string, string>>;
  readonly timeout: number;
};

type Scratch = {
  readonly root: string;
  readonly worktreeRoot: string;
  readonly spawn: ObservedSpawn[];
  readonly capsuleRequests: CapsuleProducerRequest[];
  readonly evidenceRequests: ObligationEvidencePutRequest[];
  readonly storeAppends: number[];
  readonly runtime: (allowlist?: readonly (readonly string[])[]) => ObligationCommandRuntime;
  readonly dispose: () => void;
};

const scratch = (options: { readonly contract?: string } = {}): Scratch => {
  mkdirSync(TMP, { recursive: true });
  const root = mkdtempSync(join(TMP, "gh438-command-policy-"));
  const worktreeRoot = join(root, "worktree");
  mkdirSync(join(worktreeRoot, "scripts"), { recursive: true });
  const spawn: ObservedSpawn[] = [];
  const capsuleRequests: CapsuleProducerRequest[] = [];
  const evidenceRequests: ObligationEvidencePutRequest[] = [];
  const storeAppends: number[] = [];
  const capsule: ObligationCapsulePort = {
    append: (request) => {
      capsuleRequests.push(request);
      return { ok: true, appended: true, sequence: 2, eventKey: request.eventKey };
    },
  };
  const evidence: ObligationEvidencePort = {
    put: (request) => {
      evidenceRequests.push(request);
      return { ok: true, ref: "e".repeat(64), path: join(root, "evidence.json") };
    },
  };
  const tree: MutationTreePort = {
    copy: (sourceRoot, destinationRoot) => {
      mkdirSync(destinationRoot, { recursive: true });
      void sourceRoot;
    },
    apply: () => undefined,
    remove: (destinationRoot) => {
      rmSync(destinationRoot, { recursive: true, force: true });
    },
  };
  const runtime = (
    allowlist: readonly (readonly string[])[] = [["bun", "run", "scripts/probe.ts"]],
  ): ObligationCommandRuntime => ({
    read: () => ({ ok: true, ref: REF, document: documentOf(options.contract) }),
    readFaultSet: (name) => ({
      ok: true,
      faultSet: {
        name,
        mutations: [{ path: "src/value.ts", find: "return 2", replace: "return 1" }],
      },
    }),
    readAllowlist: async () => allowlist,
    tree,
    policy: createObligationPolicyRunner({
      decide: decideCommandPolicy,
      spawn: async (file, args, options) => {
        spawn.push({
          file,
          args: [...args],
          cwd: options.cwd,
          env: options.env as Readonly<Record<string, string>>,
          timeout: options.timeout,
        });
        return {
          stdout: ` 1 pass\n 0 fail\nRan 1 test across 1 file.\n${"x".repeat(400)}`,
          stderr: "",
          status: 0,
          timedOut: false,
        };
      },
      environment: {
        PATH: "/usr/bin:/bin",
        HOME: root,
        GITHUB_TOKEN: "super-secret-token",
        PROBE_SECRET_TOKEN: "probe-secret",
      },
    }),
    store: () => ({
      path: join(root, "mutation-results.jsonl"),
      append: () => {
        storeAppends.push(1);
        return { ok: true, path: join(root, "mutation-results.jsonl") };
      },
    }),
    worktreeRoot,
    tempRoot: join(root, "temporary"),
    nowIso: () => FIXED_NOW,
    runId: "run-policy",
    git: {
      headSha: () => CANDIDATE,
      mergeBase: () => "b".repeat(40),
    },
    runTree: {
      candidate: () => ({ ok: true, root: worktreeRoot, tree: "t".repeat(64) }),
      materializeBase: () => ({ ok: true, root: worktreeRoot, tree: "b".repeat(64) }),
      cleanup: () => undefined,
    },
    evidence,
    capsule,
    environmentFingerprint: "env-fingerprint-1",
    toolVersion: "0.1.0",
    baseRef: "main-tools",
    nowMs: () => NOW_MS,
    finding: () => ({ record: () => ({ ok: true, id: "RFIND-01" }) }),
  });
  return {
    root,
    worktreeRoot,
    spawn,
    capsuleRequests,
    evidenceRequests,
    storeAppends,
    runtime,
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
};

const call = async (
  runtime: ObligationCommandRuntime,
  argv: readonly string[],
  flags: Record<string, string | true>,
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

const errorOf = (
  result: Record<string, unknown>,
): { readonly code?: string; readonly summary?: string } | undefined =>
  result.error as { readonly code?: string; readonly summary?: string } | undefined;

describe("TC-09 obligation commands run only under the delivered command policy", () => {
  test("an allowed run vector keeps the literal argv, confined cwd and credential-free environment, and the reviewer sees command, origin and bounded result", async () => {
    const facts = scratch();
    try {
      const result = await call(facts.runtime(), ["run", REF], {
        "--leg": "candidate",
        "--id": "PROOF-01",
      });
      expect(errorOf(result)).toBeUndefined();
      const data = (result.data ?? {}) as Record<string, unknown>;
      expect(data.status).toBe("PASS");
      expect(data.command).toEqual(["bun", "run", "scripts/probe.ts", "$(touch evil.txt)"]);
      expect(data.origin).toBe("tool");
      expect(typeof data.result).toBe("string");
      expect(String(data.result)).toContain("exit 0:");
      expect(String(data.result).length).toBeLessThan(260);
      expect(data.decisionId).toEqual(expect.any(String));

      expect(facts.spawn).toHaveLength(1);
      const observed = facts.spawn[0];
      expect(observed?.file).toBe("bun");
      expect(observed?.args).toEqual(["run", "scripts/probe.ts", "$(touch evil.txt)"]);
      expect(observed?.cwd.startsWith(facts.worktreeRoot)).toBe(true);
      expect(observed?.env.GITHUB_TOKEN).toBeUndefined();
      expect(observed?.env.PROBE_SECRET_TOKEN).toBeUndefined();
      expect(observed?.env.TZ).toBe("UTC");
      expect(observed?.env.GIT_TERMINAL_PROMPT).toBe("0");

      expect(facts.evidenceRequests).toHaveLength(1);
      expect(facts.capsuleRequests).toHaveLength(1);
      const request = facts.capsuleRequests[0];
      expect(request?.kind).toBe("gate.run");
      expect(request?.writer).toBe("verify");
      expect(JSON.stringify(request?.payload)).toContain("scripts/probe.ts");
      expect(request?.payload.origin).toBe("tool");
      expect(String(request?.payload.result)).toContain("exit 0:");
      expect(request?.payload.decisionId).toEqual(expect.any(String));
    } finally {
      facts.dispose();
    }
  });

  test("an off-allowlist run vector is refused with its policy decision id, runs nothing and records no event or evidence", async () => {
    const facts = scratch();
    try {
      const result = await call(facts.runtime([["pnpm", "check"]]), ["run", REF], {
        "--leg": "candidate",
        "--id": "PROOF-01",
      });
      const error = errorOf(result);
      expect(error?.code).toBe("change.command.not-allowed");
      expect(String(error?.summary).toLowerCase()).toMatch(/policy|decision/u);
      expect(String(error?.summary).length).toBeGreaterThan(10);
      expect(facts.spawn).toHaveLength(0);
      expect(facts.capsuleRequests).toHaveLength(0);
      expect(facts.evidenceRequests).toHaveLength(0);
    } finally {
      facts.dispose();
    }
  });

  test("an off-allowlist mutation vector is refused with its policy decision id and lands no store record", async () => {
    const facts = scratch();
    try {
      const result = await call(facts.runtime([["pnpm", "check"]]), ["mutate", REF], {
        "--id": "PROOF-01",
        "--fault-set": "default",
        "--role": "reviewer",
      });
      const error = errorOf(result);
      expect(error?.code).toBe("change.command.not-allowed");
      expect(String(error?.summary).toLowerCase()).toMatch(/policy|decision/u);
      expect(facts.spawn).toHaveLength(0);
      expect(facts.storeAppends).toHaveLength(0);
      expect(facts.capsuleRequests).toHaveLength(0);
      expect(facts.evidenceRequests).toHaveLength(0);
    } finally {
      facts.dispose();
    }
  });
});

const TWO_COMMAND_CONTRACT = CONTRACT.replace(
  `    - name: gate
      spec: { argv: ["bun", "run", "scripts/probe.ts", "$(touch evil.txt)"], cwd: ".", origin: tool }`,
  `    - name: slow
      spec: { argv: ["bun", "run", "scripts/probe.ts", "slow"], cwd: ".", origin: tool, timeoutMs: 500 }
    - name: plain
      spec: { argv: ["bun", "run", "scripts/probe.ts", "plain"], cwd: ".", origin: tool }`,
)
  .replace(
    `      command: {cite: gate}
      expectedOnBase: red
      requiredForMerge: true`,
    `      command: {cite: slow}
      expectedOnBase: red
      requiredForMerge: true
    - id: PROOF-02
      criterion: AC-01
      establishes: "The plain command runs under the policy."
      observable: "The policy decision and default bounded result."
      predicate: "The allowed default vector runs with no timeoutMs."
      method: command
      notProven: "That the command is benign."
      command: {cite: plain}
      expectedOnBase: red
      requiredForMerge: true`,
  )
  .replaceAll("{cite: gate}", "{cite: slow}");

describe("GH-669 obligation run and mutate pass the declared timeoutMs with the 120000 ms default", () => {
  test("the declared timeout reaches the spawn seam for that obligation only and policy facts stay unchanged", async () => {
    for (const [id, expectedTimeout] of [
      ["PROOF-01", 500],
      ["PROOF-02", 120_000],
    ] as const) {
      const runFacts = scratch({ contract: TWO_COMMAND_CONTRACT });
      try {
        const result = await call(runFacts.runtime(), ["run", REF], {
          "--leg": "candidate",
          "--id": id,
        });
        expect(errorOf(result), id).toBeUndefined();
        expect(runFacts.spawn).toHaveLength(1);
        const observed = runFacts.spawn[0];
        expect(observed?.timeout, id).toBe(expectedTimeout);
        expect(observed?.cwd.startsWith(runFacts.worktreeRoot), id).toBe(true);
        expect(observed?.env.GITHUB_TOKEN, id).toBeUndefined();
        expect(observed?.env.TZ, id).toBe("UTC");
        expect(observed?.env.GIT_TERMINAL_PROMPT, id).toBe("0");
      } finally {
        runFacts.dispose();
      }

      const mutateFacts = scratch({ contract: TWO_COMMAND_CONTRACT });
      try {
        const result = await call(mutateFacts.runtime(), ["mutate", REF], {
          "--id": id,
          "--fault-set": "default",
          "--role": "reviewer",
        });
        expect(errorOf(result), id).toBeUndefined();
        expect(mutateFacts.spawn).toHaveLength(1);
        const observed = mutateFacts.spawn[0];
        expect(observed?.timeout, id).toBe(expectedTimeout);
        expect(observed?.cwd.startsWith(mutateFacts.root), id).toBe(true);
        expect(observed?.env.GITHUB_TOKEN, id).toBeUndefined();
        expect(observed?.env.TZ, id).toBe("UTC");
      } finally {
        mutateFacts.dispose();
      }
    }
  });

  test("an off-allowlist vector with a declared timeout still refuses with nothing spawned", async () => {
    const runFacts = scratch({ contract: TWO_COMMAND_CONTRACT });
    try {
      const result = await call(runFacts.runtime([["pnpm", "check"]]), ["run", REF], {
        "--leg": "candidate",
        "--id": "PROOF-01",
      });
      expect(errorOf(result)?.code).toBe("change.command.not-allowed");
      expect(runFacts.spawn).toHaveLength(0);
    } finally {
      runFacts.dispose();
    }
    const mutateFacts = scratch({ contract: TWO_COMMAND_CONTRACT });
    try {
      const result = await call(mutateFacts.runtime([["pnpm", "check"]]), ["mutate", REF], {
        "--id": "PROOF-01",
        "--role": "reviewer",
        "--fault-set": "default",
      });
      expect(errorOf(result)?.code).toBe("change.command.not-allowed");
      expect(mutateFacts.spawn).toHaveLength(0);
    } finally {
      mutateFacts.dispose();
    }
  });
});
