/**
 * The command-policy harness (GH-435 phase 8; F-6, DM-6).
 *
 * A temporary git repository holding one committed `.jaiship/config.yaml`, a
 * recording spawn seam, and one host environment that deliberately carries a
 * tracker token, a git credential and a host secret so the minimal environment
 * can be proved by absence. Nothing here is production code: the decision and
 * the runner are the delivered ones.
 */
import { parseConfigYaml } from "@delivery-os/adapters/file";
import { emitContractDocument, parseContractValue } from "@delivery-os/core";
import type { HarnessSpawnRunner, HarnessSpawnRunnerResult } from "@delivery-os/core/contracts";
import {
  COMMAND_POLICY_DECLARATION_PATH,
  type CommandPolicyDeclarationRead,
  type CommandPolicyRunner,
  createCommandPolicyRunner,
  readCommandPolicyDeclaration,
} from "../../../../packages/adapters/src/host/command-policy-runner";
import { decideCommandPolicy } from "../../../../packages/core/src/domain/command-policy";
import {
  createTempGitRepository,
  type TempGitRepository,
} from "../../../../packages/testkit/src/commit/git-repo";

/** The repository's base allowlist: two standard gates. */
export const BASE_ALLOWLIST: readonly (readonly string[])[] = [
  ["pnpm", "test"],
  ["pnpm", "typecheck"],
];

/** The widening a change would like to grant itself. */
export const WIDENED_ALLOWLIST: readonly (readonly string[])[] = [
  ...BASE_ALLOWLIST,
  ["curl", "-s"],
];

/** One declaration document as the repository stores it. */
export const declarationText = (allow: readonly (readonly string[])[], extra = ""): string =>
  [
    "verify:",
    "  suite-map:",
    '    schemaVersion: "delivery.verify.suite-map.v1"',
    "commandPolicy:",
    "  allow:",
    ...allow.map((entry) => `    - [${entry.join(", ")}]`),
    extra,
    "",
  ]
    .filter((line) => line.length > 0 || true)
    .join("\n");

/** The pinned YAML read the production composition supplies: the delivered parser. */
export const parseDeclaration = (text: string): unknown => {
  const parsed = parseConfigYaml(text, "repository-committed", COMMAND_POLICY_DECLARATION_PATH);
  if (!parsed.ok) throw new Error("the declaration does not parse");
  return parsed.facts.values;
};

/** One spawned invocation, recorded by the double. */
export type SpawnCall = {
  readonly file: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
  readonly cwd: string;
  readonly stdin?: string;
};

/** A recording spawn seam: one deterministic result per call, never a process. */
export const recordingSpawn = (
  result: (
    call: SpawnCall,
  ) => HarnessSpawnRunnerResult | Promise<HarnessSpawnRunnerResult> = () => ({
    stdout: "ok\n",
    stderr: "",
    status: 0,
    timedOut: false,
  }),
): { readonly spawn: HarnessSpawnRunner; readonly calls: SpawnCall[] } => {
  const calls: SpawnCall[] = [];
  const spawn: HarnessSpawnRunner = async (file, args, options) => {
    const call: SpawnCall = {
      file,
      args: [...args],
      env: { ...options.env },
      cwd: options.cwd,
      ...(options.stdin === undefined ? {} : { stdin: options.stdin }),
    };
    calls.push(call);
    return await result(call);
  };
  return { spawn, calls };
};

/** The host facts the minimal environment is derived from: three of them are secrets. */
export const HOST_ENVIRONMENT: Readonly<Record<string, string | undefined>> = {
  PATH: "/usr/bin:/bin",
  HOME: "/tmp/gh435-policy-home",
  TMPDIR: "/tmp",
  GITHUB_TOKEN: "ghs_fixture_tracker_token",
  GIT_ASKPASS: "/usr/bin/fixture-askpass",
  SSH_AUTH_SOCK: "/tmp/fixture-agent.sock",
  ZAI_API_KEY: "fixture-host-secret",
  LANG: "en_US.UTF-8",
};

/** The runner over the delivered decision, the recording seam and the host facts. */
export const policyRunner = (
  options: {
    readonly spawn?: HarnessSpawnRunner;
    readonly environment?: Readonly<Record<string, string | undefined>>;
  } = {},
): { readonly runner: CommandPolicyRunner; readonly calls: SpawnCall[] } => {
  // Every call is recorded, whichever result function the case supplies.
  const recording = recordingSpawn(
    options.spawn === undefined
      ? undefined
      : (call) =>
          options.spawn?.(call.file, call.args, {
            cwd: call.cwd,
            env: call.env,
            timeout: 1,
            ...(call.stdin === undefined ? {} : { stdin: call.stdin }),
          }) as Promise<HarnessSpawnRunnerResult>,
  );
  const runner = createCommandPolicyRunner({
    decide: decideCommandPolicy,
    spawn: recording.spawn,
    environment: options.environment ?? HOST_ENVIRONMENT,
  });
  return { runner, calls: recording.calls };
};

/** A temporary repository whose committed declaration is the base allowlist. */
export type PolicyRepository = {
  readonly repo: TempGitRepository;
  /** Read one committed blob at one ref, the way the composition reads the merge base. */
  readonly readBlob: (ref: string, path: string) => string | undefined;
  /** The merge base of the change branch and its base. */
  readonly mergeBase: string;
  /** The change branch's own head, whose tree widens the allowlist. */
  readonly changeHead: string;
  /** Read the declaration at one ref through the delivered reader. */
  readonly declarationAt: (ref: string) => CommandPolicyDeclarationRead;
  dispose(): void;
};

/**
 * Build the fixture repository: one base commit with the base declaration, then a
 * change branch that widens its own allowlist in a second commit.
 */
export const createPolicyRepository = (
  options: {
    readonly base?: readonly (readonly string[])[];
    readonly widened?: readonly (readonly string[])[];
    readonly extra?: string;
  } = {},
): PolicyRepository => {
  const repo = createTempGitRepository({
    label: "gh435-policy",
    seedFiles: {
      [COMMAND_POLICY_DECLARATION_PATH]: declarationText(options.base ?? BASE_ALLOWLIST),
    },
    environment: process.env,
  });
  const git = (args: readonly string[]): string => repo.run(args).stdout;
  const baseHead = git(["rev-parse", "HEAD"]).trim();
  git(["checkout", "--quiet", "-b", "feat/GH-435/policy"]);
  repo.write(
    COMMAND_POLICY_DECLARATION_PATH,
    declarationText(options.widened ?? WIDENED_ALLOWLIST, options.extra ?? ""),
  );
  git(["add", "-A"]);
  git(["commit", "--no-verify", "--no-gpg-sign", "-m", "feat: widen the allowlist"]);
  const changeHead = git(["rev-parse", "HEAD"]).trim();
  const mergeBase = git(["merge-base", "main", "HEAD"]).trim();
  const readBlob = (ref: string, path: string): string | undefined => {
    const result = repo.run(["show", `${ref}:${path}`]);
    return result.status === 0 ? result.stdout : undefined;
  };
  return {
    repo,
    readBlob,
    mergeBase: mergeBase.length > 0 ? mergeBase : baseHead,
    changeHead,
    declarationAt: (ref) =>
      readCommandPolicyDeclaration({ ref, readBlob, parse: parseDeclaration }),
    dispose: () => repo.cleanup(),
  };
};

/** The base allowlist the offline fixture declares, as a plain value. */
export const BASE_DECLARATION: string = declarationText(BASE_ALLOWLIST);

/** The contract the write and lint refusals are exercised over: one cited vector. */
export const citedContract = (input: {
  readonly argv: readonly string[];
  readonly cwd?: string;
  readonly origin?: "tracker" | "author" | "tool";
}): string => {
  const value = {
    schemaVersion: "change.contract.v1",
    changeRef: "GH-901",
    revision: 1,
    generatedBy: "contract set@0.1.0",
    title: "the probe change",
    kind: "feature",
    milestone: "none",
    goal: {
      statement: "the probe change",
      docs: "none",
      scope: { in: ["the probe"], interfaces: [] },
      nonGoals: [],
    },
    criteria: [{ id: "AC-01", type: "example", statement: "the probe passes" }],
    facts: [],
    decisions: { taken: [], openQuestions: [] },
    proofs: {
      obligations: [
        {
          id: "PROOF-01",
          criterion: "AC-01",
          establishes: "the probe passes",
          observable: "the probe test result",
          predicate: "it exits zero",
          method: "test",
          test: "TC-01",
          notProven: "an unrun probe",
          expectedOnBase: "red",
          requiredForMerge: true,
        },
      ],
      tests: [{ id: "TC-01", path: "tests/behaviour/probe.test.ts", case: "the probe passes" }],
    },
    work: {
      commands: [
        {
          name: "probe",
          spec: { argv: [...input.argv], cwd: input.cwd ?? ".", origin: input.origin ?? "author" },
        },
      ],
      phases: [
        {
          id: "PH-01",
          title: "Write the probe contract",
          goal: "the probe lands",
          criteria: ["AC-01"],
          paths: ["tests/fixtures/contract/policy/harness.ts"],
          steps: [],
          verify: [{ cite: "probe" }],
          dependsOn: [],
          handover: { required: false, nextInputs: [] },
        },
      ],
    },
    flags: { active: [], removed: [], risks: [] },
  };
  const parsed = parseContractValue(value, { milestone: { required: false } });
  if (!parsed.ok)
    throw new Error(`the cited contract does not parse: ${JSON.stringify(parsed.failures)}`);
  return emitContractDocument(parsed.document);
};
