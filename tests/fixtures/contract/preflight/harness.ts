/**
 * The `preflight` harness (GH-435 phase 9; F-5, DM-5).
 *
 * A temporary change folder holding one stored contract, the delivered
 * `preflight` command definition, the delivered capsule producer and the
 * delivered YAML parser, over an injected runtime whose every fact is a
 * recorder. Nothing here is production code: the ports are wired the way the
 * production composition wires them, so the cases exercise the real order.
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseConfigYaml } from "@delivery-os/adapters/file";
import {
  type CommandReviewerRecord,
  type ContractYamlPort,
  emitContractDocument,
  type ImpactFacts,
  type ImpactScanDiagnostics,
  type PreflightCommandRun,
  type PreflightLiteralSearch,
  type PreflightRuntime,
  type PreflightTypedBlockFacts,
  parseCapsuleEvents,
  parseContractValue,
} from "@delivery-os/core";
import type { CapsuleEvent, CapsuleProducerPort } from "@delivery-os/core/contracts";
import {
  createPreflightCommandDefinition,
  type PreflightCommandRuntime,
} from "../../../../packages/cli/src/commands/preflight";
import { createCapsuleProducerPort } from "../../../../packages/cli/src/edge";
import { type CliDependencies, runCli } from "../../../../packages/cli/src/index";
import { bufferSink, SYNTHETIC_BRAND } from "../../../golden/helpers";

export const CHANGE_REF = "GH-902";
export const FOLDER = "doc/changes/2026-12/2026-12-04--GH-902--probe";
export const CONTRACT_FILE = `chg-${CHANGE_REF}-contract.yaml`;
export const NOW = "2026-12-04T10:00:00Z";

/** The declared write path the fixture names; it exists in the committed tree. */
export const DECLARED_PATH = "tests/fixtures/contract/preflight/harness.ts";

/** The cited path and the anchor that resolves in it. */
export const CITED_PATH = "packages/core/src/domain/command-policy.ts";
export const CITED_ANCHOR = "decideCommandPolicy";

/** The cited version the injected resolver resolves. */
export const CITED_VERSION = "1.4.4";

/** The gate the CI configuration declares. */
export const KNOWN_GATE = "ts-test";

/** The cited command, defined once and cited by name. */
export const CITED_VECTOR = ["bun", "test", "tests/behaviour/probe.test.ts"] as const;

/** The injected changed-literal set the harness derives a report from. */
export const CHANGED_LITERALS = ["preflightprobe", "probeanchor"] as const;

const yaml: ContractYamlPort = {
  parse: (text) => {
    const parsed = parseConfigYaml(text, "repository-committed", "contract");
    return parsed.ok ? { ok: true, value: parsed.facts.values } : { ok: false, reason: "parse" };
  },
};

/** The base contract value: two criteria, two facts, two proofs, one phase. */
export const baseValue = (): Record<string, unknown> => ({
  schemaVersion: "change.contract.v1",
  changeRef: CHANGE_REF,
  revision: 1,
  generatedBy: "contract set@0.1.0",
  title: "the preflight probe",
  kind: "feature",
  milestone: "none",
  goal: {
    statement: "the preflight probe",
    docs: "none",
    scope: { in: ["the probe"], interfaces: [] },
    nonGoals: [],
  },
  criteria: [
    { id: "AC-01", type: "example", statement: "the probe passes" },
    { id: "AC-02", type: "example", statement: "the probe stays green" },
  ],
  facts: [
    {
      id: "VFACT-01",
      statement: "the policy decides",
      check: { kind: "read", target: `${CITED_PATH}#${CITED_ANCHOR}`, observed: "declared" },
    },
    {
      id: "VFACT-02",
      statement: "the runtime is pinned",
      check: { kind: "version", target: CITED_VERSION, observed: "pinned" },
    },
  ],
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
      {
        id: "PROOF-02",
        criterion: "AC-02",
        establishes: "the suite stays green",
        observable: "the suite exit",
        predicate: "it exits zero",
        method: "command",
        command: { cite: "suite" },
        notProven: "an unrun suite",
        expectedOnBase: "red",
        requiredForMerge: true,
      },
    ],
    tests: [{ id: "TC-01", path: "tests/behaviour/probe.test.ts", case: "the probe passes" }],
  },
  work: {
    commands: [
      {
        name: "suite",
        spec: { argv: [...CITED_VECTOR], cwd: ".", origin: "author", expect: { exit: 0 } },
      },
    ],
    phases: [
      {
        id: "PH-01",
        title: "Write the preflight probe",
        goal: "the probe lands",
        criteria: ["AC-01", "AC-02"],
        paths: [DECLARED_PATH],
        steps: [],
        verify: [{ cite: "suite" }, { gate: KNOWN_GATE }],
        dependsOn: [],
        handover: { required: false, nextInputs: [] },
      },
    ],
  },
  flags: { active: [], removed: [], risks: [] },
});

/** The canonical stored bytes of one contract value. */
export const canonical = (value: unknown): string => {
  const parsed = parseContractValue(value, { milestone: { required: false } });
  if (!parsed.ok) {
    throw new Error(`the fixture does not parse: ${JSON.stringify(parsed.failures)}`);
  }
  return emitContractDocument(parsed.document);
};

/** One recorded command run, in the order the run asked for it. */
export type RecordedRun = { readonly argv: readonly string[]; readonly origin: string };

export type HarnessOptions = {
  readonly contract?: string;
  readonly pathExists?: (path: string) => boolean;
  readonly anchorResolves?: (path: string, anchor: string) => boolean;
  readonly versionResolves?: (version: string) => boolean;
  readonly gateNames?: readonly string[];
  readonly literals?: readonly string[];
  readonly literalCaps?: () => readonly string[];
  readonly pathCaps?: () => readonly string[];
  readonly searchLiteral?: (literal: string) => PreflightLiteralSearch;
  readonly literalSearchPolicy?: NonNullable<PreflightRuntime["literalSearchPolicy"]>;
  readonly typedBlock?: PreflightTypedBlockFacts;
  /** The injected offline impact facts (GH-544); absent reports impact skipped. */
  readonly impact?: ImpactFacts;
  /** The corpus-bound diagnostics disclosed by the injected impact facts (GH-544). */
  readonly diagnostics?: ImpactScanDiagnostics;
  /** Overrides one cited command's run: the default answers exit 0. */
  readonly runCommand?: (cited: {
    readonly argv: readonly string[];
    readonly origin: string;
  }) => Promise<PreflightCommandRun>;
  readonly refuseCapsule?: boolean;
  readonly headSha?: string | (() => string);
  readonly nowMs?: () => number;
  readonly maxConcurrentCommands?: number;
  readonly checkCache?: {
    readonly get: (key: string) => string | undefined;
    readonly put: (key: string, value: string) => void;
  };
  readonly inputFingerprint?:
    | string
    | ((changeRef: string, checkId: string) => Promise<string> | string);
};

export type PreflightHarness = {
  readonly root: string;
  readonly folder: string;
  readonly changesDirectory: string;
  readonly runtime: PreflightRuntime;
  readonly command: PreflightCommandRuntime;
  readonly runs: RecordedRun[];
  writeContract(text: string): void;
  contractBytes(): string | undefined;
  folderFiles(): readonly string[];
  events(): readonly CapsuleEvent[];
  run(args: readonly string[]): Promise<{
    readonly exitCode: number;
    readonly envelope?: Record<string, unknown>;
  }>;
  dispose(): void;
};

const okRun = (cited: {
  readonly argv: readonly string[];
  readonly origin: string;
}): PreflightCommandRun => ({
  ran: true,
  exitCode: 0,
  stdout: "ok\n",
  record: {
    argv: cited.argv,
    cwd: ".",
    origin: cited.origin as CommandReviewerRecord["origin"],
    outcome: "ran",
    exitCode: 0,
    result: "exit 0: ok",
    decisionId: "cpol-000000000000",
  },
});

/** Build one harness over a fresh temporary change folder. */
export const createPreflightHarness = (options: HarnessOptions = {}): PreflightHarness => {
  const root = mkdtempSync(join(tmpdir(), "gh435-preflight-"));
  const changesDirectory = join(root, "doc/changes");
  const folder = join(root, FOLDER);
  mkdirSync(folder, { recursive: true });
  const file = join(folder, CONTRACT_FILE);
  writeFileSync(file, options.contract ?? canonical(baseValue()));

  const runs: RecordedRun[] = [];
  const headOf = (): string =>
    typeof options.headSha === "function"
      ? options.headSha()
      : (options.headSha ?? "sha-preflight-1");
  const refuseCapsule = options.refuseCapsule ?? false;

  const producer: CapsuleProducerPort = createCapsuleProducerPort({
    changesDirectory,
    nowIso: () => NOW,
  });
  /** The refusal variant: the delivered disclosure path, without an append. */
  const refusingProducer: CapsuleProducerPort = {
    append: () => ({
      ok: false,
      code: "capsule.event-cap",
      detail: "the capsule refuses the append",
    }),
  };

  const runtime: PreflightRuntime = {
    ...(options.nowMs === undefined ? {} : { nowMs: options.nowMs }),
    ...(options.maxConcurrentCommands === undefined
      ? {}
      : { maxConcurrentCommands: options.maxConcurrentCommands }),
    ...(options.checkCache === undefined ? {} : { checkCache: options.checkCache }),
    ...(options.inputFingerprint === undefined
      ? {}
      : { inputFingerprint: options.inputFingerprint }),
    read: (changeRef) => {
      const path = join(folder, `chg-${changeRef}-contract.yaml`);
      if (!existsSync(path)) return { ok: false, reason: "missing" };
      return { ok: true, folder, file: path, bytes: readFileSync(path, "utf8") };
    },
    yaml,
    worktreeRoot: root,
    headSha: async () => headOf(),
    pathExists: options.pathExists ?? (() => true),
    anchorResolves: options.anchorResolves ?? (() => true),
    versionResolves: options.versionResolves ?? (() => true),
    runCommand: async (cited) => {
      runs.push({ argv: cited.argv, origin: cited.origin });
      if (options.runCommand !== undefined) return options.runCommand(cited);
      return okRun(cited);
    },
    literals: async () => options.literals ?? CHANGED_LITERALS,
    ...(options.literalCaps === undefined ? {} : { literalCaps: options.literalCaps }),
    ...(options.pathCaps === undefined ? {} : { pathCaps: options.pathCaps }),
    searchLiteral:
      options.searchLiteral ??
      (() => ({
        occurrences: [],
        filesRead: 0,
        truncated: false,
        skippedOversized: 0,
        unreadable: [],
      })),
    ...(options.literalSearchPolicy === undefined
      ? {}
      : { literalSearchPolicy: options.literalSearchPolicy }),
    gateNames: options.gateNames ?? [KNOWN_GATE, "TS aggregate check"],
    ...(options.typedBlock === undefined ? {} : { typedBlock: options.typedBlock }),
    ...(options.impact === undefined
      ? {}
      : {
          impact:
            options.diagnostics === undefined
              ? options.impact
              : { ...options.impact, diagnostics: () => options.diagnostics! },
        }),
  };

  const events = (): readonly CapsuleEvent[] => {
    const eventsFile = join(folder, "events.jsonl");
    if (!existsSync(eventsFile)) return [];
    const parsed = parseCapsuleEvents(readFileSync(eventsFile, "utf8"));
    return parsed.ok ? parsed.events : [];
  };

  const command: PreflightCommandRuntime = {
    preflight: runtime,
    readHeadSha: async () => headOf(),
    readEvents: () => events(),
    capsule: refuseCapsule ? refusingProducer : producer,
  };

  return {
    root,
    folder,
    changesDirectory,
    runtime,
    command,
    runs,
    writeContract: (text) => writeFileSync(file, text),
    contractBytes: () => (existsSync(file) ? readFileSync(file, "utf8") : undefined),
    folderFiles: () =>
      existsSync(folder)
        ? readdirSync(folder, { withFileTypes: true })
            .filter((entry) => entry.isFile())
            .map((entry) => entry.name)
            .sort()
        : [],
    events,
    run: async (args) => {
      const stdout = bufferSink();
      const stderr = bufferSink();
      const deps: CliDependencies = {
        brand: SYNTHETIC_BRAND,
        clock: { now: () => 1 },
        newRunId: () => "run-preflight",
        secrets: [],
        program: { commands: { preflight: createPreflightCommandDefinition(command) } },
      };
      const exitCode = await runCli(["--json", "preflight", ...args], { stdout, stderr }, deps);
      const text = stdout.value.trim();
      return {
        exitCode,
        ...(text.length === 0 ? {} : { envelope: JSON.parse(text) as Record<string, unknown> }),
      };
    },
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
};
