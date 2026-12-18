/**
 * The `lint change` harness (GH-435 phase 7).
 *
 * A temporary change folder holding one stored contract, the delivered lint
 * command definition, the delivered capsule producer and the delivered YAML
 * parser. Nothing here is production code: every port is wired the way the
 * production composition wires it, so the cases exercise the real order.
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
  CHANGE_SECRET_PATTERNS,
  type ContractYamlPort,
  compactContract,
  emitContractDocument,
  type ImpactFacts,
  type ImpactScanDiagnostics,
  type LintChangeRuntime,
  parseCapsuleEvents,
  parseContractValue,
} from "@delivery-os/core";
import type {
  CapsuleEvent,
  CapsuleProducerPort,
  ChangeRegisterGrammar,
  ContractDocument,
} from "@delivery-os/core/contracts";
import {
  createLintCommandDefinition,
  type LintCommandRuntime,
} from "../../../../packages/cli/src/commands/lint";
import { createCapsuleProducerPort } from "../../../../packages/cli/src/edge";
import { type CliDependencies, runCli } from "../../../../packages/cli/src/index";
import { bufferSink, SYNTHETIC_BRAND } from "../../../golden/helpers";

export const CHANGE_REF = "GH-901";
export const FOLDER = "doc/changes/2026-12/2026-12-04--GH-901--probe";
export const CONTRACT_FILE = `chg-${CHANGE_REF}-contract.yaml`;
export const NOW = "2026-12-04T10:00:00Z";

/** The declared path the valid fixture writes; it exists in the committed tree. */
export const DECLARED_PATH = "tests/fixtures/contract/lint/valid.yaml";

/** The injected register grammar: every change-local prefix the contract stores. */
export const GRAMMAR: ChangeRegisterGrammar = {
  schemaVersion: "id-prefix.v1",
  separator: "-",
  prefixPattern: "^[A-Z][A-Z0-9]*$",
  segmentPattern: "^[a-z0-9][a-z0-9-]*$",
  numericPattern: "^[0-9]{2,}$",
  casePolicy: "uppercase",
  rows: [
    { prefix: "AC", bodyStyle: "numeric", widths: [2], scoped: false },
    { prefix: "PROOF", bodyStyle: "numeric", widths: [2], scoped: false },
    { prefix: "VFACT", bodyStyle: "numeric", widths: [2], scoped: false },
    { prefix: "PH", bodyStyle: "numeric", widths: [2], scoped: true },
    { prefix: "TC", bodyStyle: "numeric", widths: [2], scoped: false },
    { prefix: "DEC", bodyStyle: "numeric", widths: [2], scoped: false },
    { prefix: "OQ", bodyStyle: "numeric", widths: [2], scoped: false },
    { prefix: "RSK", bodyStyle: "numeric", widths: [2], scoped: false },
  ],
};

/** The injected CI mirror table: one verify vector, one job. */
export const PROBE_VECTOR = ["bun", "test", "tests/behaviour/probe.test.ts"] as const;
export const MIRRORS = [{ argv: PROBE_VECTOR, job: "ts-test" }];

/** The shipped commands a `generatedBy` may name. */
export const SHIPPED_GENERATED_BY = [
  "contract set",
  "contract add",
  "contract revise",
  "contract path-sync",
  "contract classify",
  "state migrate",
];

/** The YAML port the command composes: the delivered parser, no second parse. */
export const yaml: ContractYamlPort = {
  parse: (text) => {
    const parsed = parseConfigYaml(text, "repository-committed", "contract");
    return parsed.ok ? { ok: true, value: parsed.facts.values } : { ok: false, reason: "parse" };
  },
};

/** The verify spec slot the base fixture declares. */
export const probeSlot = (): Record<string, unknown> => ({
  argv: [...PROBE_VECTOR],
  cwd: ".",
  origin: "author",
});

/** The base contract value every fixture starts from. */
export const baseValue = (): Record<string, unknown> => ({
  schemaVersion: "change.contract.v1",
  changeRef: CHANGE_REF,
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
    phases: [
      {
        id: "PH-01",
        title: "Write the probe contract",
        goal: "the probe lands",
        criteria: ["AC-01"],
        paths: [DECLARED_PATH],
        steps: [{ id: "PH-01-S01", action: "Write the contract", verify: [probeSlot()] }],
        verify: [{ gate: "pnpm check" }],
        dependsOn: [],
        handover: { required: false, nextInputs: [] },
      },
    ],
  },
  flags: { active: [], removed: [], risks: [] },
});

/** The canonical stored bytes of one contract value; a fixture is always canonical. */
export const canonical = (value: unknown): string => {
  const parsed = parseContractValue(value, { milestone: { required: false } });
  if (!parsed.ok) {
    throw new Error(`the fixture does not parse: ${JSON.stringify(parsed.failures)}`);
  }
  // The stored form is the compact form (F-18): the tool compacts on write, so
  // the fixture emits the same form the lint requires.
  const compacted = compactContract(parsed.document, {
    gateNames: ["pnpm check", "git diff --check"],
  });
  if (!compacted.ok) {
    throw new Error(`the fixture does not compact: ${JSON.stringify(compacted.failures)}`);
  }
  return emitContractDocument(compacted.document);
};

/** The typed document of one contract value. */
export const documentOf = (value: unknown): ContractDocument => {
  const parsed = parseContractValue(value, { milestone: { required: false } });
  if (!parsed.ok) {
    throw new Error(`the fixture does not parse: ${JSON.stringify(parsed.failures)}`);
  }
  return parsed.document;
};

export type HarnessOptions = {
  readonly contract?: string;
  readonly diff?: readonly string[];
  readonly allowlist?: readonly (readonly string[])[];
  readonly mirrors?: typeof MIRRORS;
  readonly writingCommit?: { readonly trailer: boolean };
  readonly pathExists?: (path: string) => boolean;
  readonly secretScan?: (value: string) => boolean;
  /** The creation record the lint reads (GH-496); absent is an older contract. */
  readonly deliveryMetadataDeclared?: boolean;
  readonly measures?: {
    readonly duplicateLineShareMax?: number;
    readonly wordsPerCriterionMax?: number;
    readonly noteWordsMax?: number;
  };
  /** The injected offline impact facts (GH-544); absent skips only the impact check. */
  readonly impact?: ImpactFacts;
  /** The corpus-bound diagnostics disclosed by the injected impact facts (GH-544). */
  readonly diagnostics?: ImpactScanDiagnostics;
};

export type LintHarness = {
  readonly root: string;
  readonly folder: string;
  readonly changesDirectory: string;
  readonly runtime: LintChangeRuntime;
  readonly command: LintCommandRuntime;
  setHead(sha: string): void;
  head(): string;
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

const secretScan = (value: string): boolean =>
  CHANGE_SECRET_PATTERNS.some((pattern) => pattern.test(value));

/** Build one harness over a fresh temporary change folder. */
export const createHarness = (options: HarnessOptions = {}): LintHarness => {
  const root = mkdtempSync(join(tmpdir(), "gh435-lint-"));
  const changesDirectory = join(root, "doc/changes");
  const folder = join(root, FOLDER);
  mkdirSync(folder, { recursive: true });
  const file = join(folder, CONTRACT_FILE);
  writeFileSync(file, options.contract ?? canonical(baseValue()));

  let head = "sha-lint-1";
  const producer: CapsuleProducerPort = createCapsuleProducerPort({
    changesDirectory,
    nowIso: () => NOW,
  });

  const runtime: LintChangeRuntime = {
    read: (changeRef) => {
      const path = join(folder, `chg-${changeRef}-contract.yaml`);
      if (!existsSync(path)) return { ok: false, reason: "missing" };
      return { ok: true, folder, file: path, bytes: readFileSync(path, "utf8") };
    },
    yaml,
    grammar: GRAMMAR,
    allowlist: options.allowlist ?? [["bun", "test"]],
    worktreeRoot: process.cwd(),
    pathExists: options.pathExists ?? ((path) => existsSync(join(process.cwd(), path))),
    diff: options.diff ?? [DECLARED_PATH],
    secretScan: options.secretScan ?? secretScan,
    shippedGeneratedBy: SHIPPED_GENERATED_BY,
    ...(options.writingCommit === undefined ? {} : { writingCommit: options.writingCommit }),
    mirrors: options.mirrors ?? MIRRORS,
    gateNames: ["pnpm check", "git diff --check"],
    ...(options.deliveryMetadataDeclared === undefined
      ? {}
      : { deliveryMetadataDeclared: options.deliveryMetadataDeclared }),
    ...(options.measures === undefined ? {} : { measures: options.measures }),
    ...(options.impact === undefined
      ? {}
      : {
          impact:
            options.diagnostics === undefined
              ? options.impact
              : { ...options.impact, diagnostics: () => options.diagnostics! },
        }),
  };

  const command: LintCommandRuntime = {
    readPmNotes: () => ({ ok: false, reason: "missing" }),
    readRegistry: () => ({
      ok: true,
      verifiedEmpty: true,
      recordCount: 0,
      verification: [],
      projection: { present: false },
    }),
    change: runtime,
    readHeadSha: async () => head,
    capsule: producer,
  };

  const events = (): readonly CapsuleEvent[] => {
    const eventsFile = join(folder, "events.jsonl");
    if (!existsSync(eventsFile)) return [];
    const parsed = parseCapsuleEvents(readFileSync(eventsFile, "utf8"));
    return parsed.ok ? parsed.events : [];
  };

  return {
    root,
    folder,
    changesDirectory,
    runtime,
    command,
    setHead: (sha) => {
      head = sha;
    },
    head: () => head,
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
        newRunId: () => "run-lint-change",
        secrets: [],
        program: { commands: { lint: createLintCommandDefinition(command) } },
      };
      const exitCode = await runCli(["--json", "lint", ...args], { stdout, stderr }, deps);
      const text = stdout.value.trim();
      return {
        exitCode,
        ...(text.length === 0 ? {} : { envelope: JSON.parse(text) as Record<string, unknown> }),
      };
    },
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
};
