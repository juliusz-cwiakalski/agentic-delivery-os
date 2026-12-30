/**
 * TC-06 (GH-438 AC-06) — mutation and removal run in a copy under the delivered
 * command policy, record leg mutant with an evidence reference and a gate.run
 * event, turn a survived mutation into a material coverage finding, and leave
 * the source tree, the contract and the candidate commit byte-identical.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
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
import {
  evidenceEnvironmentFingerprint,
  evidenceVaultRules,
  parseCapsuleEvents,
} from "@delivery-os/core";
import { parseDocument } from "yaml";
import {
  createCapsuleFileRuntime,
  nodeCapsuleFileSystemFacts,
} from "../../packages/adapters/src/file/capsule";
import { createNodeEvidenceVaultStore } from "../../packages/adapters/src/host/evidence-vault";
import {
  createMutationPolicyRunner,
  createNodeMutationStore,
  createNodeMutationTree,
} from "../../packages/adapters/src/host/mutation-runner";
import {
  createNodeObligationEvidencePort,
  createNodeObligationGit,
} from "../../packages/adapters/src/host/obligation-runner";
import {
  createObligationCommandDefinition,
  type ObligationCommandRuntime,
} from "../../packages/cli/src/commands/obligation";
import type {
  ContractDocument,
  ContractYamlPort,
  ObligationCoverageFinding,
} from "../../packages/core/src/contracts/index";
import {
  deriveCapsuleEventKey,
  parseCapsuleEvents as parseCapsuleEventsDomain,
  payloadFieldViolations,
  serializeCapsuleEvent,
} from "../../packages/core/src/domain/capsule";
import { decideCommandPolicy } from "../../packages/core/src/domain/command-policy";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { resolveMutationObligation } from "../../packages/core/src/domain/obligation-mutate";

const TMP = join(process.cwd(), "tmp", "tmpdir");
const REF = "GH-999";
const FIXED_NOW = "2026-12-15T10:00:00.000Z";
const NOW_MS = Date.parse(FIXED_NOW);
const ENV_FP = evidenceEnvironmentFingerprint({
  platform: "linux",
  arch: "x64",
  bunVersion: "1.4.4",
  pnpmVersion: "10.18.3",
  nodeVersion: "22.26.0",
});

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
title: "Fixture mutation removal contract"
kind: "feature"
goal:
  statement: "The fixture is a valid stored contract."
  docs: none
  scope: { in: ["One fixture."], interfaces: [] }
  nonGoals: []
criteria:
  - { id: AC-01, type: example, statement: "The mutation criterion parses." }
facts: []
decisions: { taken: [], openQuestions: [] }
proofs:
  obligations:
    - id: PROOF-01
      criterion: AC-01
      establishes: "The mutation and removal checks exercise the obligation."
      observable: "The mutation result, evidence and gate.run event."
      predicate: "The fault is detected or the removal fails the test."
      method: command
      notProven: "That the fault set is complete."
      command: {cite: gate}
      expectedOnBase: red
      requiredForMerge: true
    - id: PROOF-02
      criterion: AC-01
      establishes: "A command-less method test proof mutates and removes through its declared test path."
      observable: "The mutation result, evidence and gate.run event."
      predicate: "The resolved bun test command runs in the copy while the declared test path stays unreverted."
      method: test
      notProven: "That the test covers every branch."
      test: TC-01
      expectedOnBase: red
      requiredForMerge: true
  tests:
    - { id: TC-01, path: "src/value.test.ts", case: "the value returns 2" }
work:
  commands:
    - name: gate
      spec: { argv: ["bun", "test", "src/value.test.ts"], cwd: ".", origin: tool }
  phases:
    - id: PH-01
      title: "Prove the fixture"
      goal: "One phase."
      criteria: ["AC-01"]
      paths: ["src/value.ts", "src/value.test.ts"]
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

const git = (cwd: string, args: readonly string[]): string => {
  const result = spawnSync("git", [...args], {
    cwd,
    encoding: "utf8",
    env: {
      PATH: process.env.PATH ?? "/usr/bin:/bin",
      GIT_AUTHOR_NAME: "GH-438 fixture",
      GIT_AUTHOR_EMAIL: "fixture@example.invalid",
      GIT_COMMITTER_NAME: "GH-438 fixture",
      GIT_COMMITTER_EMAIL: "fixture@example.invalid",
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_SYSTEM: "/dev/null",
      GIT_TERMINAL_PROMPT: "0",
    },
  });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${result.stderr || result.error?.message}`);
  }
  return result.stdout;
};

type SpawnObservation = {
  readonly cwd: string;
  readonly sawValue: number;
  readonly source: string;
  readonly argv: readonly string[];
  readonly testPresent: boolean;
  readonly testContent: string;
};

type Scratch = {
  readonly root: string;
  readonly repo: string;
  readonly changesDirectory: string;
  readonly stateRoot: string;
  readonly tempRoot: string;
  readonly eventsFile: string;
  readonly contractFile: string;
  readonly baseSha: string;
  readonly candidateSha: string;
  readonly spawns: SpawnObservation[];
  readonly findings: ObligationCoverageFinding[];
  readonly runtime: () => ObligationCommandRuntime;
  readonly dispose: () => void;
};

const scratch = (): Scratch => {
  mkdirSync(TMP, { recursive: true });
  const root = mkdtempSync(join(TMP, "gh438-mutate-removal-"));
  const repo = join(root, "repo");
  const changesDirectory = join(root, "changes");
  const stateRoot = join(root, "state");
  const tempRoot = join(root, "temporary");
  mkdirSync(repo, { recursive: true });
  mkdirSync(stateRoot, { recursive: true });
  mkdirSync(tempRoot, { recursive: true });
  git(repo, ["init", "-b", "main-tools"]);
  mkdirSync(join(repo, "src"), { recursive: true });
  writeFileSync(join(repo, "src", "value.ts"), "export const value = () => 1;\n", "utf8");
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", "chore: seed the base"]);
  const baseSha = git(repo, ["rev-parse", "HEAD"]).trim();
  git(repo, ["checkout", "-b", "feat/GH-438/fixture"]);
  writeFileSync(join(repo, "src", "value.ts"), "export const value = () => 2;\n", "utf8");
  writeFileSync(
    join(repo, "src", "value.test.ts"),
    [
      'import { expect, test } from "bun:test";',
      'import { value } from "./value";',
      'test("value", () => { expect(value()).toBe(2); });',
      "",
    ].join("\n"),
    "utf8",
  );
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", "feat: land the candidate change"]);
  const candidateSha = git(repo, ["rev-parse", "HEAD"]).trim();

  const folder = join(changesDirectory, "2026-12", `2026-12-15--${REF}--fixture`);
  mkdirSync(folder, { recursive: true });
  const contractFile = join(folder, "chg-GH-999-contract.yaml");
  writeFileSync(contractFile, CONTRACT, "utf8");
  const eventsFile = join(folder, "events.jsonl");
  writeFileSync(
    eventsFile,
    `${JSON.stringify({
      schemaId: "delivery.capsule.event.v4",
      sequence: 1,
      eventKey: "seed-opened",
      workItemRef: REF,
      runId: "seed",
      kind: "capsule.opened",
      writer: "contract",
      occurredAt: FIXED_NOW,
      payload: { contractVersion: "delivery.capsule.v1", workItemRef: REF },
    })}\n`,
    "utf8",
  );

  const spawns: SpawnObservation[] = [];
  const findings: ObligationCoverageFinding[] = [];
  const runtime = (): ObligationCommandRuntime => {
    const vault = createNodeEvidenceVaultStore({
      stateRoot,
      rules: evidenceVaultRules,
    });
    const capsuleRuntime = createCapsuleFileRuntime({
      changesDirectory,
      fs: nodeCapsuleFileSystemFacts(),
      nowIso: () => FIXED_NOW,
      rules: {
        parse: parseCapsuleEvents,
        serialize: serializeCapsuleEvent,
        payloadFieldViolations,
        deriveEventKey: deriveCapsuleEventKey,
      },
    });
    return {
      read: () => ({ ok: true, ref: REF, document: documentOf() }),
      readFaultSet: (name) => {
        const faultSet =
          name === "default"
            ? {
                name,
                mutations: [{ path: "src/value.ts", find: "() => 2", replace: "() => 1" }],
              }
            : name === "noop"
              ? {
                  name,
                  mutations: [
                    { path: "src/value.ts", find: "() => 2", replace: "() => 2 /* survived */" },
                  ],
                }
              : undefined;
        return faultSet === undefined
          ? { ok: false, code: "change.ref.unresolved", detail: `no fault set ${name}` }
          : { ok: true, faultSet };
      },
      readAllowlist: async () => [["bun", "test"]],
      tree: createNodeMutationTree(),
      policy: createMutationPolicyRunner({
        decide: decideCommandPolicy,
        spawn: async (file, args, options) => {
          const source = readFileSync(join(options.cwd, "src", "value.ts"), "utf8");
          const sawValue = source.includes("() => 2") ? 2 : 1;
          let testPresent = false;
          let testContent = "";
          try {
            testContent = readFileSync(join(options.cwd, "src", "value.test.ts"), "utf8");
            testPresent = true;
          } catch {
            testPresent = false;
          }
          spawns.push({
            cwd: options.cwd,
            sawValue,
            source,
            argv: [file, ...args],
            testPresent,
            testContent,
          });
          return sawValue === 2
            ? {
                stdout: " 1 pass\n 0 fail\nRan 1 test across 1 file.\n",
                stderr: "",
                status: 0,
                timedOut: false,
              }
            : {
                stdout: " 0 pass\n 1 fail\nRan 1 test across 1 file.\n",
                stderr: "expect(value()).toBe(2)",
                status: 1,
                timedOut: false,
              };
        },
        environment: { PATH: "/usr/bin:/bin" },
      }),
      store: () => createNodeMutationStore(stateRoot, REF),
      worktreeRoot: repo,
      tempRoot,
      nowIso: () => FIXED_NOW,
      runId: "run-mutant",
      git: createNodeObligationGit({ root: repo }),
      evidence: createNodeObligationEvidencePort({
        vault,
        repositoryId: "repo-1",
        toolVersion: "0.1.0",
      }),
      capsule: {
        append: (request) =>
          capsuleRuntime.append({
            changeRef: request.changeRef,
            workspaceChangesDirectory: changesDirectory,
            writer: request.writer,
            kind: request.kind,
            eventKey: request.eventKey,
            payload: request.payload,
            runId: request.runId ?? "run-mutant",
            ...(request.occurredAt === undefined ? {} : { occurredAt: request.occurredAt }),
          }),
      },
      environmentFingerprint: ENV_FP,
      toolVersion: "0.1.0",
      baseRef: "main-tools",
      nowMs: () => NOW_MS,
      finding: () => ({
        record: (request) => {
          findings.push(request);
          return { ok: true, id: `RFIND-${String(findings.length).padStart(2, "0")}` };
        },
      }),
    };
  };
  return {
    root,
    repo,
    changesDirectory,
    stateRoot,
    tempRoot,
    eventsFile,
    contractFile,
    baseSha,
    candidateSha,
    spawns,
    findings,
    runtime,
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
};

const call = async (
  runtime: ObligationCommandRuntime,
  flags: Record<string, string | true>,
): Promise<Record<string, unknown>> => {
  const definition = createObligationCommandDefinition(runtime);
  return (await definition.handler({
    command: "obligation",
    flags,
    argv: [],
    positionals: ["mutate", REF],
    brand: { binaryName: "jaiship", workingName: "jaiship" } as never,
  })) as Record<string, unknown>;
};

const errorOf = (
  result: Record<string, unknown>,
): { readonly code?: string; readonly summary?: string } | undefined =>
  result.error as { readonly code?: string; readonly summary?: string } | undefined;

const gateRunPayloads = (eventsFile: string): Record<string, unknown>[] =>
  readFileSync(eventsFile, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as Record<string, unknown>)
    .filter((event) => event.kind === "gate.run")
    .map((event) => (event.payload ?? {}) as Record<string, unknown>);

afterAll(() => {
  // Each scratch root removes itself; TMP stays the repo-local anchor.
});

describe("TC-06 mutation and removal run in a copy and record leg mutant evidence", () => {
  test("a killed mutation records leg mutant, an evidence reference and gate.run, leaving the source and contract unchanged", async () => {
    const facts = scratch();
    try {
      const sourceBefore = readFileSync(join(facts.repo, "src", "value.ts"), "utf8");
      const result = await call(facts.runtime(), {
        "--id": "PROOF-01",
        "--fault-set": "default",
        "--role": "reviewer",
      });
      expect(errorOf(result)).toBeUndefined();
      const data = (result.data ?? {}) as Record<string, unknown>;
      expect(data.status).toBe("killed");
      expect(data.leg).toBe("mutant");
      expect(data.faultSet).toBe("default");
      expect(String(data.evidence ?? "")).toMatch(/^[a-f0-9]{64}$/u);
      expect(data.evidence).toBeDefined();
      expect(facts.findings).toHaveLength(0);
      expect(facts.spawns).toHaveLength(1);
      expect(facts.spawns[0]?.sawValue).toBe(1);
      expect(facts.spawns[0]?.cwd.startsWith(facts.tempRoot)).toBe(true);
      expect(facts.spawns[0]?.cwd.startsWith(facts.repo)).toBe(false);
      expect(readFileSync(join(facts.repo, "src", "value.ts"), "utf8")).toBe(sourceBefore);

      const payloads = gateRunPayloads(facts.eventsFile);
      expect(payloads).toHaveLength(1);
      const payload = payloads[0] ?? {};
      expect(payload.leg).toBe("mutant");
      expect(payload.status).toBe("killed");
      expect(payload.faultSet).toBe("default");
      expect(payload.removal).toBeUndefined();
      expect(payload.evidence).toBe(data.evidence);
      expect(payload.candidate).toBe(facts.candidateSha);
      expect(payloadFieldViolations("gate.run", payload)).toEqual([]);

      const parsed = parseCapsuleEventsDomain(readFileSync(facts.eventsFile, "utf8"));
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.events.filter((event) => event.kind === "gate.run")).toHaveLength(1);
        expect(parsed.events.at(-1)?.writer).toBe("verify");
      }

      const vault = createNodeEvidenceVaultStore({
        stateRoot: facts.stateRoot,
        rules: evidenceVaultRules,
      });
      const fetched = vault.get({
        context: {
          repositoryId: "repo-1",
          changeRef: REF,
          changeId: "repo-1:GH-999",
          commit: facts.candidateSha,
          tree: String(payload.tree ?? ""),
          environmentFingerprint: ENV_FP,
          attemptId: "run-mutant",
          nowMs: NOW_MS,
          nowIso: FIXED_NOW,
        },
        ref: String(data.evidence ?? ""),
      });
      expect(fetched.ok).toBe(true);
      if (fetched.ok) {
        const body = JSON.parse(fetched.body) as Record<string, unknown>;
        expect(body.leg).toBe("mutant");
        expect(body.status).toBe("killed");
        expect(body.obligationId).toBe("PROOF-01");
        expect(body.removal).toBe(false);
      }

      const leftovers = existsSync(facts.tempRoot)
        ? readdirSync(facts.tempRoot).filter((entry) => entry.startsWith("obligation-mutate-"))
        : [];
      expect(leftovers).toEqual([]);
    } finally {
      facts.dispose();
    }
  }, 30_000);

  test("a survived mutation records leg mutant, gate.run and a material coverage finding", async () => {
    const facts = scratch();
    try {
      const sourceBefore = readFileSync(join(facts.repo, "src", "value.ts"), "utf8");
      const result = await call(facts.runtime(), {
        "--id": "PROOF-01",
        "--fault-set": "noop",
        "--role": "reviewer",
      });
      expect(errorOf(result)).toBeUndefined();
      const data = (result.data ?? {}) as Record<string, unknown>;
      expect(data.status).toBe("survived");
      expect(data.leg).toBe("mutant");
      expect(String(data.evidence ?? "")).toMatch(/^[a-f0-9]{64}$/u);
      expect(data.finding).toEqual({ id: "RFIND-01" });
      expect(facts.findings).toHaveLength(1);
      expect(facts.findings[0]).toMatchObject({
        category: "coverage",
        materiality: "material",
        raisedBy: "reviewer",
        obligationId: "PROOF-01",
      });
      expect(facts.findings[0]?.summary).toContain("PROOF-01");

      const payload = gateRunPayloads(facts.eventsFile).at(-1) ?? {};
      expect(payload.leg).toBe("mutant");
      expect(payload.status).toBe("survived");
      expect(payload.faultSet).toBe("noop");
      expect(payload.evidence).toBe(data.evidence);
      expect(payloadFieldViolations("gate.run", payload)).toEqual([]);
      expect(readFileSync(join(facts.repo, "src", "value.ts"), "utf8")).toBe(sourceBefore);
    } finally {
      facts.dispose();
    }
  }, 30_000);

  test("--removal reverts the changed source path in the copy to the merge base and records leg mutant removal evidence", async () => {
    const facts = scratch();
    try {
      const sourceBefore = readFileSync(join(facts.repo, "src", "value.ts"), "utf8");
      const result = await call(facts.runtime(), {
        "--id": "PROOF-01",
        "--removal": true,
        "--role": "reviewer",
      });
      expect(errorOf(result)).toBeUndefined();
      const data = (result.data ?? {}) as Record<string, unknown>;
      expect(data.status).toBe("killed");
      expect(data.leg).toBe("mutant");
      expect(data.removal).toBe(true);
      expect(data.faultSet).toBe("removal");
      expect(String(data.evidence ?? "")).toMatch(/^[a-f0-9]{64}$/u);
      expect(facts.spawns).toHaveLength(1);
      expect(facts.spawns[0]?.sawValue).toBe(1);
      expect(facts.spawns[0]?.cwd.startsWith(facts.tempRoot)).toBe(true);
      expect(readFileSync(join(facts.repo, "src", "value.ts"), "utf8")).toBe(sourceBefore);

      const payload = gateRunPayloads(facts.eventsFile).at(-1) ?? {};
      expect(payload.leg).toBe("mutant");
      expect(payload.removal).toBe(true);
      expect(payload.faultSet).toBe("removal");
      expect(payload.mergeBase).toBe(facts.baseSha);
      expect(payload.candidate).toBe(facts.candidateSha);
      expect(payload.evidence).toBe(data.evidence);
      expect(payloadFieldViolations("gate.run", payload)).toEqual([]);

      const parsed = parseCapsuleEvents(readFileSync(facts.eventsFile, "utf8"));
      expect(parsed.ok).toBe(true);
    } finally {
      facts.dispose();
    }
  }, 30_000);

  test("a command-less method test proof runs its resolved command under --removal and keeps its own declared test path", async () => {
    const resolved = resolveMutationObligation(documentOf(), "PROOF-02");
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(resolved.command).toEqual({
        argv: ["bun", "test", "src/value.test.ts"],
        cwd: ".",
        origin: "tool",
      });
    }
    const facts = scratch();
    try {
      const sourceBefore = readFileSync(join(facts.repo, "src", "value.ts"), "utf8");
      const testBefore = readFileSync(join(facts.repo, "src", "value.test.ts"), "utf8");
      const contractBefore = readFileSync(facts.contractFile, "utf8");
      const result = await call(facts.runtime(), {
        "--id": "PROOF-02",
        "--removal": true,
        "--role": "reviewer",
      });
      expect(errorOf(result)).toBeUndefined();
      const data = (result.data ?? {}) as Record<string, unknown>;
      expect(data.status).toBe("killed");
      expect(data.leg).toBe("mutant");
      expect(data.removal).toBe(true);
      expect(data.faultSet).toBe("removal");
      expect(data.command).toEqual(["bun", "test", "src/value.test.ts"]);
      expect(data.cwd).toBe(".");
      expect(String(data.evidence ?? "")).toMatch(/^[a-f0-9]{64}$/u);
      expect(facts.spawns).toHaveLength(1);
      expect(facts.spawns[0]?.argv).toEqual(["bun", "test", "src/value.test.ts"]);
      expect(facts.spawns[0]?.cwd.startsWith(facts.tempRoot)).toBe(true);
      expect(facts.spawns[0]?.sawValue).toBe(1);
      expect(facts.spawns[0]?.testPresent).toBe(true);
      expect(facts.spawns[0]?.testContent).toContain("toBe(2)");
      expect(readFileSync(join(facts.repo, "src", "value.ts"), "utf8")).toBe(sourceBefore);
      expect(readFileSync(join(facts.repo, "src", "value.test.ts"), "utf8")).toBe(testBefore);
      expect(readFileSync(facts.contractFile, "utf8")).toBe(contractBefore);

      const payload = gateRunPayloads(facts.eventsFile).at(-1) ?? {};
      expect(payload.leg).toBe("mutant");
      expect(payload.removal).toBe(true);
      expect(payload.faultSet).toBe("removal");
      expect(payload.mergeBase).toBe(facts.baseSha);
      expect(payload.candidate).toBe(facts.candidateSha);
      expect(payload.command).toEqual(["bun", "test", "src/value.test.ts"]);
      expect(payload.evidence).toBe(data.evidence);
      expect(payloadFieldViolations("gate.run", payload)).toEqual([]);

      const parsed = parseCapsuleEvents(readFileSync(facts.eventsFile, "utf8"));
      expect(parsed.ok).toBe(true);
    } finally {
      facts.dispose();
    }
  }, 30_000);

  test("--removal and --fault-set together are refused before any command runs", async () => {
    const facts = scratch();
    try {
      const result = await call(facts.runtime(), {
        "--id": "PROOF-01",
        "--removal": true,
        "--fault-set": "default",
        "--role": "reviewer",
      });
      expect(errorOf(result)?.code).toBe("change.schema.invalid");
      expect(facts.spawns).toHaveLength(0);
      expect(gateRunPayloads(facts.eventsFile)).toHaveLength(0);
    } finally {
      facts.dispose();
    }
  }, 30_000);
});
