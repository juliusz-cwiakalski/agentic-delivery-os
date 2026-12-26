/**
 * TC-02 (GH-438 AC-02) — the base and candidate legs run on their trees and
 * record the complete run fields: status, five counts, candidate, tree,
 * command, duration, environment fingerprint and an evidence reference, plus
 * one gate.run audit event and one vault body. The base leg materializes the
 * merge-base tree by digest with the change's test files added once, runs the
 * acceptance obligations once per change, and a moved merge base or changed
 * candidate/obligation/watchlist/environment makes the run STALE.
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
  evaluateObligationRunStaleness,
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
  createNodeObligationEvidencePort,
  createNodeObligationGit,
  createNodeObligationTree,
  createObligationPolicyRunner,
} from "../../packages/adapters/src/host/obligation-runner";
import {
  createObligationCommandDefinition,
  type ObligationCommandRuntime,
} from "../../packages/cli/src/commands/obligation";
import type { ContractDocument, ContractYamlPort } from "../../packages/core/src/contracts/index";
import {
  payloadFieldViolations as capsulePayloadViolations,
  deriveCapsuleEventKey,
  parseCapsuleEvents as parseCapsuleEventsDomain,
  serializeCapsuleEvent,
} from "../../packages/core/src/domain/capsule";
import { decideCommandPolicy } from "../../packages/core/src/domain/command-policy";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { runPrivacyScan } from "../../scripts/checks/privacy-literals";
import { createPrivacyRepo, readLiveRegistry } from "../checks/privacy-support";
import { LIVE_REGISTRY_PATH } from "../fixtures/privacy-literals/registry";

const TMP = join(process.cwd(), "tmp", "tmpdir");
const REF = "GH-999";
const FIXED_NOW = "2026-12-15T10:00:00.000Z";
const NOW_MS = Date.parse(FIXED_NOW);
const ENV_FACTS = {
  platform: "linux",
  arch: "x64",
  bunVersion: "1.4.4",
  pnpmVersion: "10.18.3",
  nodeVersion: "22.26.0",
};
const ENV_FP = evidenceEnvironmentFingerprint(ENV_FACTS);
const CHARACTERIZATION_BASELINE_ARGV = [
  "bun",
  "test",
  "tests/checks/contract-schema-examples.test.ts",
  "tests/checks/contract-error-table.test.ts",
  "tests/checks/contract-prompt-inventory.test.ts",
  "tests/behaviour/contract-cli-entrypoint.test.ts",
  "tests/behaviour/capsule-verify-producer.test.ts",
  "tests/structure/capsule-contract.test.ts",
  "tests/structure/content-inventory.test.ts",
  "tests/behaviour/definition-of-done-findings.test.ts",
  "tests/behaviour/verify-gates-lifecycle.test.ts",
  "tests/behaviour/obligation-mutate.test.ts",
  "tests/behaviour/preflight-pass.test.ts",
] as const;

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
title: "Fixture two-leg obligation contract"
kind: "feature"
goal:
  statement: "The fixture is a valid stored contract."
  docs: none
  scope: { in: ["One fixture."], interfaces: [] }
  nonGoals: []
criteria:
  - { id: "AC-01", type: "example", statement: "The first criterion parses." }
  - { id: "AC-02", type: "example", statement: "The second criterion parses." }
facts: []
decisions: { taken: [], openQuestions: [] }
proofs:
  obligations:
    - id: PROOF-01
      criterion: AC-01
      establishes: "The acceptance test observes the candidate value."
      observable: "The acceptance test run counts and status."
      predicate: "The candidate leg passes and the base leg fails the assertion."
      method: test
      notProven: "That the test covers every branch."
      test: TC-01
      expectedOnBase: red
      requiredForMerge: true
    - id: PROOF-02
      criterion: AC-02
      establishes: "The acceptance set runs once per change."
      observable: "The acceptance test run counts and status."
      predicate: "The candidate leg passes and the base leg fails the assertion."
      method: test
      notProven: "That the test covers every branch."
      test: TC-01
      expectedOnBase: red
      requiredForMerge: true
    - id: PROOF-03
      criterion: AC-02
      establishes: "A cited command whose joined argv exceeds 256 chars runs and records PASS."
      observable: "The candidate obligation run envelope, gate.run event and vault record."
      predicate: "The candidate leg is PASS, appends a gate.run event and stores the 502-char joined argv as producer.command with no change.schema.invalid refusal."
      method: command
      notProven: "That every command over the producer bound is benign."
      command: { cite: characterization-baseline }
      expectedOnBase: green
      requiredForMerge: true
  tests:
    - { id: TC-01, path: "tests/acceptance/probe.test.ts", case: "the probe observes value 2" }
work:
  commands:
    - name: gate
      spec: { argv: ["bun", "test", "tests/acceptance/probe.test.ts"], cwd: ".", origin: tool }
    - name: characterization-baseline
      spec:
        argv: ["bun", "test", "tests/checks/contract-schema-examples.test.ts", "tests/checks/contract-error-table.test.ts", "tests/checks/contract-prompt-inventory.test.ts", "tests/behaviour/contract-cli-entrypoint.test.ts", "tests/behaviour/capsule-verify-producer.test.ts", "tests/structure/capsule-contract.test.ts", "tests/structure/content-inventory.test.ts", "tests/behaviour/definition-of-done-findings.test.ts", "tests/behaviour/verify-gates-lifecycle.test.ts", "tests/behaviour/obligation-mutate.test.ts", "tests/behaviour/preflight-pass.test.ts"]
        cwd: "."
        origin: author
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

type Scratch = {
  readonly root: string;
  readonly repo: string;
  readonly changesDirectory: string;
  readonly stateRoot: string;
  readonly tempRoot: string;
  readonly eventsFile: string;
  readonly baseSha: string;
  readonly candidateSha: string;
  readonly spawnCalls: {
    readonly cwd: string;
    readonly sawValue: number;
    readonly hasTest: boolean;
    readonly timeout: number;
  }[];
  readonly dispose: () => void;
};

const scratch = (): Scratch => {
  mkdirSync(TMP, { recursive: true });
  const root = mkdtempSync(join(TMP, "gh438-run-legs-"));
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
  mkdirSync(join(repo, "tests", "acceptance"), { recursive: true });
  writeFileSync(
    join(repo, "tests", "acceptance", "probe.test.ts"),
    [
      'import { expect, test } from "bun:test";',
      'import { value } from "../../src/value";',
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
  const spawnCalls: {
    readonly cwd: string;
    readonly sawValue: number;
    readonly hasTest: boolean;
    readonly timeout: number;
  }[] = [];
  return {
    root,
    repo,
    changesDirectory,
    stateRoot,
    tempRoot,
    eventsFile,
    baseSha,
    candidateSha,
    spawnCalls,
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
};

const runtimeOf = (
  facts: Scratch,
  spawnOverride?: Parameters<typeof createObligationPolicyRunner>[0]["spawn"],
): ObligationCommandRuntime => {
  const vault = createNodeEvidenceVaultStore({
    stateRoot: facts.stateRoot,
    rules: evidenceVaultRules,
  });
  const capsuleRuntime = createCapsuleFileRuntime({
    changesDirectory: facts.changesDirectory,
    fs: nodeCapsuleFileSystemFacts(),
    nowIso: () => FIXED_NOW,
    rules: {
      parse: parseCapsuleEvents,
      serialize: serializeCapsuleEvent,
      payloadFieldViolations: capsulePayloadViolations,
      deriveEventKey: deriveCapsuleEventKey,
    },
  });
  return {
    read: () => ({ ok: true, ref: REF, document: documentOf() }),
    readFaultSet: (name) => ({
      ok: false,
      code: "change.ref.unresolved",
      detail: `no fault set ${name}`,
    }),
    readAllowlist: async () => [["bun", "test"]],
    tree: {
      copy: () => undefined,
      apply: () => undefined,
      remove: () => undefined,
    },
    policy: createObligationPolicyRunner({
      decide: decideCommandPolicy,
      spawn:
        spawnOverride ??
        (async (_file, _args, options) => {
          const valueText = readFileSync(join(options.cwd, "src", "value.ts"), "utf8");
          const value = valueText.includes("() => 2") ? 2 : 1;
          const hasTest = existsSync(join(options.cwd, "tests", "acceptance", "probe.test.ts"));
          facts.spawnCalls.push({
            cwd: options.cwd,
            sawValue: value,
            hasTest,
            timeout: options.timeout,
          });
          return value === 2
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
        }),
      environment: { PATH: "/usr/bin:/bin" },
    }),
    store: () => ({
      path: join(facts.stateRoot, "mutation-results.jsonl"),
      append: () => ({ ok: true, path: join(facts.stateRoot, "mutation-results.jsonl") }),
    }),
    worktreeRoot: facts.repo,
    tempRoot: facts.tempRoot,
    nowIso: () => FIXED_NOW,
    runId: "run-legs",
    git: createNodeObligationGit({ root: facts.repo }),
    runTree: createNodeObligationTree({
      worktreeRoot: facts.repo,
      tempRoot: facts.tempRoot,
    }),
    evidence: createNodeObligationEvidencePort({
      vault,
      repositoryId: "repo-1",
      toolVersion: "0.1.0",
      branch: "feat/GH-438/fixture",
      ref: "refs/heads/feat/GH-438/fixture",
    }),
    capsule: {
      append: (request) =>
        capsuleRuntime.append({
          changeRef: request.changeRef,
          workspaceChangesDirectory: facts.changesDirectory,
          writer: request.writer,
          kind: request.kind,
          eventKey: request.eventKey,
          payload: request.payload,
          runId: request.runId ?? "run-legs",
          ...(request.occurredAt === undefined ? {} : { occurredAt: request.occurredAt }),
        }),
    },
    environmentFingerprint: ENV_FP,
    toolVersion: "0.1.0",
    baseRef: "main-tools",
    nowMs: () => NOW_MS,
    finding: () => ({ record: () => ({ ok: true, id: "RFIND-01" }) }),
  };
};

const run = async (
  runtime: ObligationCommandRuntime,
  flags: Record<string, string | true>,
): Promise<Record<string, unknown>> => {
  const definition = createObligationCommandDefinition(runtime);
  return (await definition.handler({
    command: "obligation",
    flags,
    argv: [],
    positionals: ["run", REF],
    brand: { binaryName: "jaiship", workingName: "jaiship" } as never,
  })) as Record<string, unknown>;
};

const payloadsFrom = (eventsFile: string): Record<string, unknown>[] =>
  readFileSync(eventsFile, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as Record<string, unknown>)
    .filter((event) => event.kind === "gate.run")
    .map((event) => (event.payload ?? {}) as Record<string, unknown>);

afterAll(() => {
  // Each scratch root removes itself; TMP stays the shared repo-local anchor.
});

describe("TC-02 base and candidate legs record complete fields and go stale", () => {
  test("base materializes the merge-base tree with the test file once, candidate runs on its tree, and both record the complete fields", async () => {
    const facts = scratch();
    try {
      const runtime = runtimeOf(facts);
      const baseResult = await run(runtime, { "--leg": "base", "--scope": "acceptance" });
      expect(baseResult.error).toBeUndefined();
      const baseData = (baseResult.data ?? {}) as Record<string, unknown>;
      expect(baseData.leg).toBe("base");
      expect(baseData.status).toBe("FAIL");
      expect(baseData.redKind).toBe("assertion-failure");
      expect(baseData.candidate).toBe(facts.candidateSha);
      expect(String(baseData.tree ?? "").length).toBeGreaterThan(0);
      expect(baseData.mergeBase).toBe(facts.baseSha);
      expect(baseData.origin).toBe("tool");
      expect(typeof baseData.durationMs).toBe("number");
      expect(String(baseData.environmentFingerprint ?? "").length).toBeGreaterThan(2);
      expect(String(baseData.evidence ?? "")).toMatch(/^[a-f0-9]{64}$/u);
      expect((baseData.counts as Record<string, number>).selected).toBeGreaterThanOrEqual(1);
      expect((baseData.counts as Record<string, number>).executed).toBeGreaterThanOrEqual(1);
      expect((baseData.counts as Record<string, number>).failed).toBeGreaterThanOrEqual(1);
      expect((baseData.counts as Record<string, number>).passed).toBe(0);
      expect(JSON.stringify(baseResult)).toContain(facts.candidateSha);

      // The acceptance set shares one command and runs once per change.
      expect(facts.spawnCalls).toHaveLength(1);
      expect(facts.spawnCalls[0]?.sawValue).toBe(1);
      expect(facts.spawnCalls[0]?.hasTest).toBe(true);
      expect(facts.spawnCalls[0]?.cwd.startsWith(facts.tempRoot)).toBe(true);
      expect(facts.spawnCalls[0]?.cwd.startsWith(facts.repo)).toBe(false);

      const baseEvents = payloadsFrom(facts.eventsFile);
      expect(baseEvents).toHaveLength(2);
      for (const payload of baseEvents) {
        expect(payload.leg).toBe("base");
        expect(payload.candidate).toBe(facts.candidateSha);
        expect(payload.mergeBase).toBe(facts.baseSha);
        expect(payload.tree).toBe(baseData.tree);
        expect(payload.status).toBe("FAIL");
        expect(payload.redKind).toBe("assertion-failure");
        expect(payload.evidence).toBe(baseData.evidence);
        expect(capsulePayloadViolations("gate.run", payload)).toEqual([]);
      }
      expect(baseEvents.map((payload) => payload.subject).sort()).toEqual(["PROOF-01", "PROOF-02"]);

      // The vault holds the complete test-execution body under its content hash.
      const vault = createNodeEvidenceVaultStore({
        stateRoot: facts.stateRoot,
        rules: evidenceVaultRules,
      });
      const baseRef = String(baseData.evidence ?? "");
      const fetched = vault.get({
        context: {
          repositoryId: "repo-1",
          changeRef: REF,
          changeId: "repo-1:GH-999",
          branch: "feat/GH-438/fixture",
          ref: "refs/heads/feat/GH-438/fixture",
          commit: facts.candidateSha,
          tree: String(baseData.tree ?? ""),
          environmentFingerprint: ENV_FP,
          attemptId: "run-legs",
          nowMs: NOW_MS,
          nowIso: FIXED_NOW,
        },
        ref: baseRef,
      });
      expect(fetched.ok).toBe(true);
      if (fetched.ok) {
        const body = JSON.parse(fetched.body) as Record<string, unknown>;
        expect(body.leg).toBe("base");
        expect(body.obligationIds).toEqual(["PROOF-01", "PROOF-02"]);
        expect(body.status).toBe("FAIL");
      }

      // The base scratch tree was removed after the leg closed.
      expect(
        existsSync(facts.tempRoot)
          ? readdirSync(facts.tempRoot).filter((entry) => entry.startsWith("obligation-base-"))
          : [],
      ).toEqual([]);

      const candidateResult = await run(runtime, { "--leg": "candidate", "--scope": "acceptance" });
      expect(candidateResult.error).toBeUndefined();
      const candidateData = (candidateResult.data ?? {}) as Record<string, unknown>;
      expect(candidateData.leg).toBe("candidate");
      expect(candidateData.status).toBe("PASS");
      expect(candidateData.redKind).toBeUndefined();
      expect(candidateData.candidate).toBe(facts.candidateSha);
      expect(candidateData.tree).not.toBe(baseData.tree);
      expect(candidateData.mergeBase).toBe(facts.baseSha);
      expect((candidateData.counts as Record<string, number>).selected).toBe(1);
      expect((candidateData.counts as Record<string, number>).executed).toBe(1);
      expect((candidateData.counts as Record<string, number>).passed).toBe(1);
      expect((candidateData.counts as Record<string, number>).failed).toBe(0);
      expect((candidateData.counts as Record<string, number>).skipped).toBe(0);
      expect(String(candidateData.evidence ?? "")).toMatch(/^[a-f0-9]{64}$/u);
      expect(candidateData.evidence).not.toBe(baseData.evidence);
      expect(JSON.stringify(candidateResult)).toContain(facts.candidateSha);

      expect(facts.spawnCalls).toHaveLength(2);
      expect(facts.spawnCalls[1]?.cwd).toBe(facts.repo);
      expect(facts.spawnCalls[1]?.sawValue).toBe(2);
      expect(facts.spawnCalls[1]?.hasTest).toBe(true);

      const allEvents = payloadsFrom(facts.eventsFile);
      expect(allEvents).toHaveLength(4);
      const candidateEvents = allEvents.slice(2);
      for (const payload of candidateEvents) {
        expect(payload.leg).toBe("candidate");
        expect(payload.status).toBe("PASS");
        expect(payload.redKind).toBeUndefined();
        expect(payload.evidence).toBe(candidateData.evidence);
        expect(capsulePayloadViolations("gate.run", payload)).toEqual([]);
      }

      // The capsule parses as whole lines: the manually seeded opened event keeps
      // its v4 line while every runtime-appended event is v5, and the fold counts
      // all four gate.run events toward the gate-run input.
      const parsed = parseCapsuleEventsDomain(readFileSync(facts.eventsFile, "utf8"));
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.events.filter((event) => event.kind === "gate.run")).toHaveLength(4);
        const seeded = parsed.events.filter((event) => event.eventKey === "seed-opened");
        expect(seeded.every((event) => event.schemaId === "delivery.capsule.event.v4")).toBe(true);
        const appended = parsed.events.filter((event) => event.eventKey !== "seed-opened");
        expect(appended.every((event) => event.schemaId === "delivery.capsule.event.v5")).toBe(
          true,
        );
      }

      // A moved merge base makes the base run stale.
      const baseRecord = {
        leg: "base" as const,
        mergeBase: facts.baseSha,
        candidate: facts.candidateSha,
        tree: String(baseData.tree ?? ""),
        environment: ENV_FP,
        obligationDigest: "obligation-digest",
        watchlistDigest: "watchlist-digest",
      };
      const baseCurrent = { ...baseRecord };
      expect(
        evaluateObligationRunStaleness({
          recorded: baseRecord,
          current: baseCurrent,
          recordedStatus: "FAIL",
        }),
      ).toEqual({ stale: false, status: "FAIL", reasons: [] });
      const movedBase = evaluateObligationRunStaleness({
        recorded: baseRecord,
        current: { ...baseCurrent, mergeBase: "b".repeat(40) },
      });
      expect(movedBase.stale).toBe(true);
      expect(movedBase.status).toBe("STALE");
      expect(movedBase.reasons.join(" ")).toContain("merge base");

      // A changed candidate, tree, obligation, watchlist or environment makes
      // the candidate run stale; a changed candidate alone does not stale base.
      const candidateRecord = {
        leg: "candidate" as const,
        mergeBase: facts.baseSha,
        candidate: facts.candidateSha,
        tree: String(candidateData.tree ?? ""),
        environment: ENV_FP,
        obligationDigest: "obligation-digest",
        watchlistDigest: "watchlist-digest",
      };
      for (const [label, current] of [
        ["candidate", { ...candidateRecord, candidate: "c".repeat(40) }],
        ["tree", { ...candidateRecord, tree: "t".repeat(64) }],
        ["obligation", { ...candidateRecord, obligationDigest: "other-obligation" }],
        ["watchlist", { ...candidateRecord, watchlistDigest: "other-watchlist" }],
        ["environment", { ...candidateRecord, environment: "other-environment" }],
      ] as const) {
        const stale = evaluateObligationRunStaleness({
          recorded: candidateRecord,
          current,
          recordedStatus: "PASS",
        });
        expect(stale.stale, label).toBe(true);
        expect(stale.status, label).toBe("STALE");
        expect(stale.reasons.length, label).toBeGreaterThan(0);
      }
      expect(
        evaluateObligationRunStaleness({
          recorded: baseRecord,
          current: { ...baseRecord, candidate: "c".repeat(40) },
          recordedStatus: "PASS",
        }).stale,
      ).toBe(false);
    } finally {
      facts.dispose();
    }
  }, 30_000);

  test("a cited command whose joined argv exceeds 256 chars records candidate PASS, a gate.run event and vault evidence", async () => {
    const facts = scratch();
    try {
      const runtime = runtimeOf(facts);
      const expectedCommand = CHARACTERIZATION_BASELINE_ARGV.join(" ");
      expect(expectedCommand.length).toBe(502);
      expect(expectedCommand.length).toBeGreaterThan(256);

      const result = await run(runtime, { "--leg": "candidate", "--id": "PROOF-03" });
      expect(result.error).toBeUndefined();
      expect(JSON.stringify(result)).not.toContain("change.schema.invalid");
      const data = (result.data ?? {}) as Record<string, unknown>;
      expect(data.leg).toBe("candidate");
      expect(data.obligationId).toBe("PROOF-03");
      expect(data.status).toBe("PASS");
      expect(data.command).toEqual([...CHARACTERIZATION_BASELINE_ARGV]);
      expect(String(data.evidence ?? "")).toMatch(/^[a-f0-9]{64}$/u);

      const events = payloadsFrom(facts.eventsFile);
      expect(events).toHaveLength(1);
      expect(events[0]?.subject).toBe("PROOF-03");
      expect(events[0]?.leg).toBe("candidate");
      expect(events[0]?.status).toBe("PASS");
      expect(events[0]?.command).toEqual([...CHARACTERIZATION_BASELINE_ARGV]);
      expect(events[0]?.evidence).toBe(data.evidence);

      const vault = createNodeEvidenceVaultStore({
        stateRoot: facts.stateRoot,
        rules: evidenceVaultRules,
      });
      const shown = vault.show({
        context: {
          repositoryId: "repo-1",
          changeRef: REF,
          changeId: "repo-1:GH-999",
          branch: "feat/GH-438/fixture",
          ref: "refs/heads/feat/GH-438/fixture",
          commit: facts.candidateSha,
          tree: String(data.tree ?? ""),
          environmentFingerprint: ENV_FP,
          attemptId: "run-legs",
          nowMs: NOW_MS,
          nowIso: FIXED_NOW,
        },
        ref: String(data.evidence ?? ""),
      });
      expect(shown.ok).toBe(true);
      if (shown.ok) {
        expect(shown.record.producer.command).toBe(expectedCommand);
        expect(shown.record.producer.role).toBe("tool");
        expect(shown.record.producer.toolVersion).toBe("0.1.0");
      }
    } finally {
      facts.dispose();
    }
  }, 30_000);
});

describe("GH-669 obligation run forwards the resolved command timeoutMs and keeps 120000 default", () => {
  test("the candidate leg passes declared timeoutMs to the policy runner and uses 120000 when absent", async () => {
    const declared = scratch();
    try {
      const baseDocument = documentOf();
      const timedDocument: ContractDocument = {
        ...baseDocument,
        work: {
          ...baseDocument.work,
          commands: baseDocument.work.commands?.map((definition) =>
            definition.name === "characterization-baseline"
              ? { ...definition, spec: { ...definition.spec, timeoutMs: 4321 } }
              : definition,
          ),
        },
      };
      const timedRuntime: ObligationCommandRuntime = {
        ...runtimeOf(declared),
        read: () => ({ ok: true, ref: REF, document: timedDocument }),
      };
      const result = await run(timedRuntime, { "--leg": "candidate", "--id": "PROOF-03" });
      expect(result.error).toBeUndefined();
      expect(declared.spawnCalls).toHaveLength(1);
      expect(declared.spawnCalls[0]?.timeout).toBe(4321);
      expect(declared.spawnCalls[0]?.cwd).toBe(declared.repo);
    } finally {
      declared.dispose();
    }

    const absent = scratch();
    try {
      const result = await run(runtimeOf(absent), { "--leg": "candidate", "--id": "PROOF-03" });
      expect(result.error).toBeUndefined();
      expect(absent.spawnCalls).toHaveLength(1);
      expect(absent.spawnCalls[0]?.timeout).toBe(120_000);
    } finally {
      absent.dispose();
    }
  }, 30_000);
});

const GH587_USER = "q7x9m2p4r6t8v0";
const GH587_TOKEN = ["ZQ7XK9M2P4R6T8V0", "W1Y3A5B7C9D2E4F6"].join("");
const gh587HostPath = (...segments: readonly string[]): string =>
  ["", "home", GH587_USER, ...segments].join("/");
const gh587Leak = (hostPath: string): string =>
  `error: Cannot find module '${hostPath}'\napi_key=${GH587_TOKEN}\nBearer ${GH587_TOKEN}\n`;
const gh587Spawn =
  (stderr: string): Parameters<typeof createObligationPolicyRunner>[0]["spawn"] =>
  async () => ({ stdout: "", stderr, status: 1, timedOut: false });

const gateRunEventsFrom = (eventsFile: string): Record<string, unknown>[] =>
  readFileSync(eventsFile, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as Record<string, unknown>)
    .filter((event) => event.kind === "gate.run");

const evidenceBodyTextOf = (facts: Scratch, ref: string, tree: string): string => {
  const vault = createNodeEvidenceVaultStore({
    stateRoot: facts.stateRoot,
    rules: evidenceVaultRules,
  });
  const fetched = vault.get({
    context: {
      repositoryId: "repo-1",
      changeRef: REF,
      changeId: "repo-1:GH-999",
      branch: "feat/GH-438/fixture",
      ref: "refs/heads/feat/GH-438/fixture",
      commit: facts.candidateSha,
      tree,
      environmentFingerprint: ENV_FP,
      attemptId: "run-legs",
      nowMs: NOW_MS,
      nowIso: FIXED_NOW,
    },
    ref,
  });
  if (!fetched.ok) throw new Error(`evidence body missing for ${ref}`);
  return fetched.body;
};

const expectGh587Sanitized = (text: unknown): void => {
  const value = String(text);
  expect(value.length).toBeLessThanOrEqual(200);
  expect(value).toContain("<path>");
  expect(value).toContain("Cannot find module");
  expect(value).toContain("<redacted>");
  expect(value.endsWith("Bearer <redacted>")).toBe(true);
  expect(value).not.toContain(GH587_USER);
  expect(value).not.toContain(GH587_TOKEN);
};

describe("GH-587 obligation run persists sanitized error results", () => {
  test("base and candidate legs replace absolute host paths with <path> while preserving bound, secrets, status, counts and event keys", async () => {
    const facts = scratch();
    try {
      const hostPath = gh587HostPath("worktrees", "agentic-delivery", "src", "missing.ts");
      const runtime = runtimeOf(facts, gh587Spawn(gh587Leak(hostPath)));
      const baseResult = await run(runtime, { "--leg": "base", "--scope": "acceptance" });
      expect(baseResult.error).toBeUndefined();
      const baseData = (baseResult.data ?? {}) as Record<string, unknown>;
      expect(baseData.leg).toBe("base");
      expect(baseData.status).toBe("ERROR");
      expect(baseData.redKind).toBe("unresolved-import");
      expect(baseData.counts).toEqual({
        selected: 1,
        executed: 1,
        passed: 0,
        failed: 0,
        skipped: 0,
      });
      expect(String(baseData.tree ?? "").length).toBeGreaterThan(0);
      expectGh587Sanitized(baseData.result);

      const candidateResult = await run(runtime, {
        "--leg": "candidate",
        "--scope": "acceptance",
      });
      expect(candidateResult.error).toBeUndefined();
      const candidateData = (candidateResult.data ?? {}) as Record<string, unknown>;
      expect(candidateData.leg).toBe("candidate");
      expect(candidateData.status).toBe("ERROR");
      expect(candidateData.redKind).toBe("unresolved-import");
      expect(candidateData.counts).toEqual({
        selected: 1,
        executed: 1,
        passed: 0,
        failed: 0,
        skipped: 0,
      });
      expect(String(candidateData.tree ?? "").length).toBeGreaterThan(0);
      expectGh587Sanitized(candidateData.result);

      const events = gateRunEventsFrom(facts.eventsFile);
      expect(events).toHaveLength(4);
      for (const [leg, data] of [
        ["base", baseData],
        ["candidate", candidateData],
      ] as const) {
        const records = (data.records ?? []) as Record<string, unknown>[];
        expect(records).toHaveLength(2);
        const legEvents = events.filter(
          (event) => (event.payload as Record<string, unknown>).leg === leg,
        );
        expect(legEvents).toHaveLength(2);

        const evidenceText = evidenceBodyTextOf(
          facts,
          String(data.evidence ?? ""),
          String(data.tree ?? ""),
        );
        const evidenceBody = JSON.parse(evidenceText) as Record<string, unknown>;
        expect(evidenceBody.leg).toBe(leg);
        expect(evidenceBody.status).toBe("ERROR");
        expect(evidenceBody.redKind).toBe("unresolved-import");
        expect(evidenceBody.counts).toEqual({
          selected: 1,
          executed: 1,
          passed: 0,
          failed: 0,
          skipped: 0,
        });
        expect(evidenceBody.tree).toBe(data.tree);
        expectGh587Sanitized(evidenceBody.result);

        for (const record of records) {
          expect(record.leg).toBe(leg);
          expect(record.status).toBe("ERROR");
          expect(record.redKind).toBe("unresolved-import");
          expect(record.counts).toEqual({
            selected: 1,
            executed: 1,
            passed: 0,
            failed: 0,
            skipped: 0,
          });
          expect(record.tree).toBe(data.tree);
          expectGh587Sanitized(record.result);
        }

        for (const event of legEvents) {
          const payload = event.payload as Record<string, unknown>;
          expect(payload.status).toBe("ERROR");
          expect(payload.redKind).toBe("unresolved-import");
          expect(payload.counts).toEqual({
            selected: 1,
            executed: 1,
            passed: 0,
            failed: 0,
            skipped: 0,
          });
          expect(payload.tree).toBe(data.tree);
          expectGh587Sanitized(payload.result);
          const expectedKey = deriveCapsuleEventKey([
            REF,
            "gate.run",
            String(payload.subject),
            leg,
            facts.candidateSha,
            String(payload.tree),
            String(payload.evidence),
          ]);
          expect(event.eventKey).toBe(expectedKey);
          expect(records.map((record) => record.eventKey)).toContain(event.eventKey);
        }
      }
    } finally {
      facts.dispose();
    }
  }, 30_000);

  test("an unresolved-import error with an absolute host path yields privacy-clean persisted artifacts while the unsanitized control fires", async () => {
    const facts = scratch();
    try {
      const hostPath = gh587HostPath("worktrees", "privacy", "src", "missing.ts");
      const leaked = gh587Leak(hostPath);
      const runtime = runtimeOf(facts, gh587Spawn(leaked));
      const baseResult = await run(runtime, { "--leg": "base", "--scope": "acceptance" });
      expect(baseResult.error).toBeUndefined();
      const candidateResult = await run(runtime, {
        "--leg": "candidate",
        "--scope": "acceptance",
      });
      expect(candidateResult.error).toBeUndefined();
      const baseData = (baseResult.data ?? {}) as Record<string, unknown>;
      const candidateData = (candidateResult.data ?? {}) as Record<string, unknown>;
      const eventsContent = readFileSync(facts.eventsFile, "utf8");
      const evidenceTexts = [
        evidenceBodyTextOf(facts, String(baseData.evidence ?? ""), String(baseData.tree ?? "")),
        evidenceBodyTextOf(
          facts,
          String(candidateData.evidence ?? ""),
          String(candidateData.tree ?? ""),
        ),
      ];
      const homePrefix = ["", "home", GH587_USER].join("/");
      for (const text of [eventsContent, ...evidenceTexts]) {
        expect(text).not.toContain(homePrefix);
        expect(text).not.toContain(GH587_TOKEN);
      }
      const scanRepo = createPrivacyRepo({
        "changes/events.jsonl": eventsContent,
        "evidence/base.json": evidenceTexts[0] ?? "",
        "evidence/candidate.json": evidenceTexts[1] ?? "",
      });
      try {
        const outcome = runPrivacyScan(scanRepo.root);
        expect(outcome.failures).toEqual([]);
        expect(outcome.violations).toEqual([]);
        expect(outcome.summary?.scannedFiles).toBeGreaterThan(0);
      } finally {
        scanRepo.cleanup();
      }
      const positiveRepo = createPrivacyRepo({ "scanned/unsanitized.txt": `${leaked}` });
      try {
        const fired = runPrivacyScan(positiveRepo.root);
        expect(fired.failures).toEqual([]);
        expect(
          fired.violations.some(
            (violation) => violation.ruleOrEntryId === "private.absolute-user-path",
          ),
        ).toBe(true);
      } finally {
        positiveRepo.cleanup();
      }
    } finally {
      facts.dispose();
    }
  }, 30_000);

  test("the live registry carries no GH-587 allowlist entry and seeded event lines stay byte-identical", async () => {
    const registry = readLiveRegistry();
    for (const entry of [...registry.allowlist, ...registry.exclusions]) {
      expect(entry.id.toLowerCase()).not.toContain("gh-587");
      expect(entry.id.toLowerCase()).not.toContain("gh587");
      expect(entry.path.toLowerCase()).not.toContain("gh-587");
      expect(entry.path.toLowerCase()).not.toContain("gh587");
    }
    const registryRaw = readFileSync(join(process.cwd(), LIVE_REGISTRY_PATH), "utf8");
    expect(registryRaw).not.toContain("GH-587");
    expect(registryRaw).not.toContain("gh-587");
    expect(registryRaw).not.toContain("gh587");

    const facts = scratch();
    try {
      const seeded = readFileSync(facts.eventsFile, "utf8");
      expect(seeded.length).toBeGreaterThan(0);
      const runtime = runtimeOf(
        facts,
        gh587Spawn(gh587Leak(gh587HostPath("worktrees", "seeded", "src", "missing.ts"))),
      );
      const result = await run(runtime, { "--leg": "candidate", "--scope": "acceptance" });
      expect(result.error).toBeUndefined();
      const after = readFileSync(facts.eventsFile, "utf8");
      expect(after.startsWith(seeded)).toBe(true);
      expect(after.length).toBeGreaterThan(seeded.length);
    } finally {
      facts.dispose();
    }
  }, 30_000);
});
