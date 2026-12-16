/**
 * GH-438 acceptance suite — verification evidence (structured change artifacts, T5).
 *
 * Authored before the coder phases by the acceptance author. Every case drives
 * the shipped entrypoint over the production composition in a scratch repository
 * and asserts public behaviour for
 * AC-01..AC-13: the obligation guard, two legs, statuses and red kinds,
 * waivers, watchlists and owner gates, mutation/removal, definition of done,
 * the acceptance-author ordering/path guard, command policy, the host evidence
 * vault, its retention and caps, provenance/trust and the #93 quality gate.
 *
 * On the base tree the tests compile and are expected red: the surfaces they
 * pin (obligation run, gate.run, evidence family, waiver flags, ordering and
 * path guards, DoD status reads and quality execution evidence) do not yet
 * exist.
 */
import { afterEach, describe, expect, test } from "bun:test";
import {
  type Dirent,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import * as deliveryCore from "@delivery-os/core";
import type {
  BrandIdentity,
  CapsuleEvent,
  ContractDocument,
  HarnessSpawnRunner,
  HarnessSpawnRunnerResult,
} from "@delivery-os/core/contracts";
import { parseDocument } from "yaml";
import { runEntrypoint } from "../../packages/cli/src/entrypoint";
import type { CommandProgram } from "../../packages/cli/src/index";
import {
  createProductionComposer,
  type ProductionCompositionFacts,
} from "../../packages/cli/src/production";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import {
  APPROVED_BASE,
  createHostFixture,
  type HostFixture,
  stateOverrideVariable,
} from "../fixtures/projects/state-scope";
import {
  addWorktree,
  createRepository,
  git,
  removeDirectory,
} from "../fixtures/projects/temp-repos";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";

const REF = "GH-438";
const BRANCH = `feat/${REF}/verification-evidence`;
const FOLDER = `doc/changes/2026-12/2026-12-15--${REF}--verification-evidence`;
const SEED_TIME = "2026-12-15T10:00:00.000Z";
const CLOCK_NOW = Date.parse(SEED_TIME);
const ACCEPTANCE_PATH = "tests/acceptance/verification-evidence.acceptance.test.ts";
const PROBE_TEST_PATH = "tests/acceptance/probe.acceptance.test.ts";
const BODY_MAX_BYTES = 10_485_760;

const BRAND: BrandIdentity = SYNTHETIC_BRAND;
const IDENTITY_VARIABLE = `${BRAND.environmentPrefix}AGENT_IDENTITY`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const yamlScalar = (value: unknown): string => {
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value === null) return "null";
  if (Array.isArray(value)) return `[${value.map(yamlScalar).join(", ")}]`;
  if (isRecord(value)) {
    const entries = Object.entries(value).filter(([, item]) => item !== undefined);
    return `{${entries.map(([key, item]) => `${key}: ${yamlScalar(item)}`).join(", ")}}`;
  }
  return JSON.stringify(String(value));
};

const compactYaml = (record: Readonly<Record<string, unknown>>): string => {
  const entries = Object.entries(record).filter(([, value]) => value !== undefined);
  return `{${entries.map(([key, value]) => `${key}: ${yamlScalar(value)}`).join(", ")}}`;
};

type ObligationSpec = Readonly<Record<string, unknown>>;

const fullObligation = (
  overrides: Readonly<Record<string, unknown>> = {},
): Record<string, unknown> => {
  const base: Record<string, unknown> = {
    id: "PROOF-01",
    criterion: "AC-01",
    establishes: "the probe runs",
    observable: "the runner output",
    predicate: "the probe exits zero",
    method: "test",
    notProven: "an unrun probe",
    test: "TC-01",
    expectedOnBase: "red",
    requiredForMerge: true,
  };
  return { ...base, ...overrides };
};

const commandObligation = (
  command: Record<string, unknown>,
  overrides: Readonly<Record<string, unknown>> = {},
): Record<string, unknown> => {
  const base: Record<string, unknown> = {
    id: "PROOF-01",
    criterion: "AC-01",
    establishes: "the command runs",
    observable: "the command output",
    predicate: "the command exits zero",
    method: "command",
    notProven: "an unrun command",
    command,
    expectedOnBase: "red",
    requiredForMerge: true,
  };
  return { ...base, ...overrides };
};

type PhaseSpec = {
  readonly id: string;
  readonly title?: string;
  readonly goal?: string;
  readonly criteria?: readonly string[];
  readonly paths?: readonly unknown[];
  readonly steps?: readonly unknown[];
  readonly verify?: readonly unknown[];
  readonly dependsOn?: readonly string[];
  readonly executor?: string;
};

type ContractSpec = {
  readonly ref?: string;
  readonly activeFlags?: readonly string[];
  readonly criteria?: readonly { readonly id: string; readonly statement: string }[];
  readonly obligations?: readonly ObligationSpec[];
  readonly tests?: readonly { readonly id: string; readonly path: string; readonly case: string }[];
  readonly commands?: readonly { readonly name: string; readonly spec: Record<string, unknown> }[];
  readonly phases?: readonly PhaseSpec[];
};

const defaultPhases = (acceptanceFirst: boolean): readonly PhaseSpec[] => {
  if (acceptanceFirst) {
    return [
      {
        id: "PH-01",
        title: "Write the acceptance tests first",
        goal: "the acceptance tests exist before code",
        criteria: ["AC-01"],
        paths: [ACCEPTANCE_PATH],
        steps: [
          {
            id: "PH-01-S01",
            action: "Write the acceptance test",
            verify: [{ cite: "gate" }],
          },
        ],
        verify: [{ cite: "gate" }],
        dependsOn: [],
        executor: "acceptance-author",
      },
      {
        id: "PH-02",
        title: "Deliver the probe",
        goal: "the probe lands",
        criteria: ["AC-01"],
        paths: ["src/value.ts"],
        steps: [
          {
            id: "PH-02-S01",
            action: "Write the probe",
            verify: [{ cite: "gate" }],
          },
        ],
        verify: [{ cite: "gate" }],
        dependsOn: ["PH-01"],
      },
    ];
  }
  return [
    {
      id: "PH-01",
      title: "Deliver the probe",
      goal: "the probe lands",
      criteria: ["AC-01"],
      paths: ["src/value.ts"],
      steps: [
        {
          id: "PH-01-S01",
          action: "Write the probe",
          verify: [{ cite: "gate" }],
        },
      ],
      verify: [{ cite: "gate" }],
      dependsOn: [],
    },
  ];
};

const phasesYaml = (phases: readonly PhaseSpec[]): string =>
  phases
    .map((phase) => {
      const lines: string[] = [];
      lines.push(`    - id: ${yamlScalar(phase.id)}`);
      lines.push(`      title: ${yamlScalar(phase.title ?? "Deliver the probe")}`);
      lines.push(`      goal: ${yamlScalar(phase.goal ?? "the probe lands")}`);
      lines.push(`      criteria: ${yamlScalar(phase.criteria ?? ["AC-01"])}`);
      lines.push(`      paths: ${yamlScalar(phase.paths ?? ["src/value.ts"])}`);
      lines.push(
        `      steps: ${yamlScalar(
          phase.steps ?? [
            {
              id: `${phase.id}-S01`,
              action: "Write the probe",
              verify: [{ cite: "gate" }],
            },
          ],
        )}`,
      );
      lines.push(`      verify: ${yamlScalar(phase.verify ?? [{ cite: "gate" }])}`);
      lines.push(`      dependsOn: ${yamlScalar(phase.dependsOn ?? [])}`);
      lines.push(`      handover: ${yamlScalar({ required: true, nextInputs: [] })}`);
      if (phase.executor !== undefined) {
        lines.push(`      executor: ${yamlScalar(phase.executor)}`);
      }
      return lines.join("\n");
    })
    .join("\n");

const contractYaml = (spec: ContractSpec = {}): string => {
  const ref = spec.ref ?? REF;
  const criteria = spec.criteria ?? [{ id: "AC-01", statement: "the probe runs" }];
  const obligations = spec.obligations ?? [fullObligation()];
  const tests = spec.tests ?? [{ id: "TC-01", path: PROBE_TEST_PATH, case: "the probe runs" }];
  const commands = spec.commands ?? [
    {
      name: "gate",
      spec: {
        argv: ["bun", "test", PROBE_TEST_PATH],
        cwd: ".",
        origin: "tool",
      },
    },
  ];
  const phases = spec.phases ?? defaultPhases(false);
  const activeFlags = spec.activeFlags ?? [];
  const obligationLines =
    obligations.length === 0
      ? ["  obligations: []"]
      : ["  obligations:", ...obligations.map((item) => `    - ${compactYaml(item)}`)];
  const testLines =
    tests.length === 0
      ? ["  tests: []"]
      : ["  tests:", ...tests.map((item) => `    - ${compactYaml(item)}`)];
  const commandLines =
    commands.length === 0
      ? []
      : [
          "  commands:",
          ...commands.flatMap((item) => [
            `    - name: ${yamlScalar(item.name)}`,
            `      spec: ${compactYaml(item.spec)}`,
          ]),
        ];
  return [
    'schemaVersion: "change.contract.v1"',
    `changeRef: ${yamlScalar(ref)}`,
    "revision: 1",
    'generatedBy: "contract set@0.1.0"',
    `title: ${yamlScalar("the verification evidence probe")}`,
    'kind: "feature"',
    'changeType: "feat"',
    "deliveryRequest:",
    `  title: ${yamlScalar(`feat(${ref}): the verification evidence probe`)}`,
    '  description: "The verification evidence probe lands with one declared delivery request."',
    "goal:",
    '  statement: "the probe runs"',
    "  docs: none",
    "  scope:",
    '    in: ["the probe"]',
    "    interfaces: []",
    "  nonGoals: []",
    "criteria:",
    ...criteria.map(
      (item) =>
        `  - {id: ${yamlScalar(item.id)}, type: "example", statement: ${yamlScalar(item.statement)}}`,
    ),
    "facts: []",
    "decisions: { taken: [], openQuestions: [] }",
    "proofs:",
    ...obligationLines,
    ...testLines,
    "work:",
    ...commandLines,
    "  phases:",
    phasesYaml(phases),
    `flags: {active: ${yamlScalar(activeFlags)}, removed: [], risks: []}`,
    "",
  ].join("\n");
};

const DEFAULT_CONFIG = [
  "commandPolicy:",
  "  allow:",
  "    - [bun, test]",
  "    - [bun, run, scripts/probe.ts]",
  "    - [bun, run, scripts/flaky.ts]",
  "    - [git, diff]",
  "surfaceMap:",
  "  schemaVersion: delivery.surface-map.v1",
  "  flags:",
  "    data:",
  "      - packages/core/src/state/**",
  "    security:",
  "      - packages/core/src/security/**",
  "  protected:",
  "    - .jaiship/config.yaml",
  "  thinCoverageBelow: 0.6",
  "verify:",
  "  suite-map:",
  '    schemaVersion: "delivery.verify.suite-map.v1"',
  "    jobs:",
  '      - job: "bun check"',
  "        suites:",
  "          - tests",
  "          - lint",
  "    local:",
  "      - tests",
  "      - lint",
  "provider:",
  "  profiles:",
  "    profiles:",
  "      delivery:",
  "        tier: standard",
  "        providers: []",
  "        seats:",
  "          coder: {model: deepseek/deepseek-flash, pacingClass: judgment, capability: text-only}",
  "",
].join("\n");

const DEFAULT_CI = [
  "jobs:",
  "  check:",
  "    name: bun check",
  "    runs-on: ubuntu-latest",
  "    steps:",
  "      - run: git diff --check",
  "      - run: bun run check",
  "",
].join("\n");

const DEFAULT_PACKAGE_JSON = `${JSON.stringify(
  {
    name: "gh438-fixture",
    private: true,
    type: "module",
    scripts: { check: "bun test" },
  },
  null,
  2,
)}\n`;

const contractPort = {
  parse: (text: string) => {
    const parsed = parseDocument(text, { schema: "core", uniqueKeys: true, prettyErrors: false });
    if (parsed.errors.length > 0) return { ok: false as const, reason: "parse" as const };
    return { ok: true as const, value: parsed.toJS() };
  },
};

const canonicalContract = (text: string): string => {
  const parsed = parseContractDocument(text, contractPort, { milestone: { required: false } });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
  const document: ContractDocument = parsed.document;
  return deliveryCore.emitContractDocument(document);
};

const defaultFaultSet = (name: string, find: string, replace: string): string =>
  [
    `name: ${name}`,
    "mutations:",
    "  - path: src/value.ts",
    `    find: ${JSON.stringify(find)}`,
    `    replace: ${JSON.stringify(replace)}`,
    "",
  ].join("\n");

const seedEvent = (
  ref: string,
  sequence: number,
  kind: string,
  writer: string,
  payload: Readonly<Record<string, unknown>>,
  occurredAt = SEED_TIME,
): string =>
  `${JSON.stringify({
    schemaId: "delivery.capsule.event.v3",
    sequence,
    eventKey: `seed-${sequence}`,
    workItemRef: ref,
    runId: "seed",
    kind,
    writer,
    occurredAt,
    payload,
  })}\n`;

const complete = (ref: string, sequence: number, state: string): string =>
  seedEvent(ref, sequence, "phase.transition", "phase", {
    phaseId: state,
    operation: "complete",
    outcome: "landed",
  });

const seededEvents = (ref: string, extraFlags: readonly string[] = []): string => {
  const lines = [
    seedEvent(ref, 1, "capsule.opened", "contract", {
      contractVersion: "delivery.capsule.v1",
      workItemRef: ref,
    }),
    complete(ref, 2, "intake"),
    complete(ref, 3, "preflight"),
    complete(ref, 4, "contract"),
    complete(ref, 5, "pre_code_read"),
    complete(ref, 6, "delivery"),
    complete(ref, 7, "review"),
    complete(ref, 8, "gates"),
  ];
  let sequence = 9;
  for (const flag of extraFlags) {
    lines.push(
      seedEvent(ref, sequence, "change.classified", "contract", {
        flag,
        reason: `confirmed ${flag}`,
        changeRef: ref,
        flags: extraFlags,
      }),
    );
    sequence += 1;
  }
  return lines.join("");
};

const PM_NOTES = [
  `change_id: ${REF}`,
  'title: "the verification evidence probe"',
  "notes:",
  '  - text: "the probe is seeded"',
  "    type: info",
  '    date: "2026-12-15"',
  "",
].join("\n");

type Run = {
  readonly exitCode: number;
  readonly envelope?: Record<string, unknown>;
  readonly stdout: string;
  readonly stderr: string;
};

type Probe = {
  readonly root: string;
  readonly rootScope: string;
  readonly folder: string;
  readonly contractFile: string;
  readonly eventsFile: string;
  readonly brand: BrandIdentity;
  readonly host: HostFixture;
  readonly stateRoot: string;
  readonly program: CommandProgram;
  readonly setClock: (nowMs: number) => void;
  readonly run: (
    argv: readonly string[],
    options?: { readonly environment?: Readonly<Record<string, string>> },
  ) => Promise<Run>;
};

type ProbeOptions = {
  readonly contract?: string;
  readonly canonicalizeContract?: boolean;
  readonly config?: string;
  readonly packageJson?: string;
  readonly events?: string;
  readonly baseFiles?: Readonly<Record<string, string>>;
  readonly branchFiles?: Readonly<Record<string, string>>;
  readonly faultSets?: Readonly<Record<string, string>>;
  readonly environment?: Readonly<Record<string, string>>;
  readonly harnessSpawnRunner?: HarnessSpawnRunner;
  readonly githubTransport?: NonNullable<ProductionCompositionFacts["githubTransport"]>;
  readonly clockNowMs?: number;
};

const cleanups: (() => void)[] = [];
const SAVED = {
  GIT_CONFIG_GLOBAL: process.env.GIT_CONFIG_GLOBAL,
  GIT_CONFIG_SYSTEM: process.env.GIT_CONFIG_SYSTEM,
  GIT_AUTHOR_NAME: process.env.GIT_AUTHOR_NAME,
  GIT_AUTHOR_EMAIL: process.env.GIT_AUTHOR_EMAIL,
  GIT_COMMITTER_NAME: process.env.GIT_COMMITTER_NAME,
  GIT_COMMITTER_EMAIL: process.env.GIT_COMMITTER_EMAIL,
};

afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) {
    try {
      cleanup();
    } catch {
      // A fixture cleanup failure must not mask the test result.
    }
  }
  for (const [key, value] of Object.entries(SAVED)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const gitEnv = (): void => {
  process.env.GIT_CONFIG_GLOBAL = "/dev/null";
  process.env.GIT_CONFIG_SYSTEM = "/dev/null";
  process.env.GIT_AUTHOR_NAME = "GH-438 fixture";
  process.env.GIT_AUTHOR_EMAIL = "fixture@example.invalid";
  process.env.GIT_COMMITTER_NAME = "GH-438 fixture";
  process.env.GIT_COMMITTER_EMAIL = "fixture@example.invalid";
};

const writeTree = (root: string, files: Readonly<Record<string, string>>): void => {
  for (const [path, text] of Object.entries(files)) {
    const target = join(root, path);
    mkdirSync(join(target, ".."), { recursive: true });
    writeFileSync(target, text, "utf8");
  }
};

const composeProbe = async (
  root: string,
  rootScope: string,
  host: HostFixture,
  options: ProbeOptions,
  environmentOverride: Readonly<Record<string, string>> = {},
): Promise<Probe> => {
  const contractFile = join(root, FOLDER, `chg-${REF}-contract.yaml`);
  const eventsFile = join(root, FOLDER, "events.jsonl");
  let nowMs = options.clockNowMs ?? CLOCK_NOW;
  const environment: Record<string, string | undefined> = {
    HOME: host.home,
    [stateOverrideVariable(BRAND)]: host.hostRoot,
    PATH: process.env.PATH ?? "/usr/bin:/bin",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_SYSTEM: "/dev/null",
    GIT_AUTHOR_NAME: "GH-438 fixture",
    GIT_AUTHOR_EMAIL: "fixture@example.invalid",
    GIT_COMMITTER_NAME: "GH-438 fixture",
    GIT_COMMITTER_EMAIL: "fixture@example.invalid",
    GIT_TERMINAL_PROMPT: "0",
    ...options.environment,
    ...environmentOverride,
  };
  const credentials: NonNullable<ProductionCompositionFacts["credentials"]> = {
    resolve: () => ({ ok: true, material: { value: "synthetic-acceptance-token" } }),
  };
  const transport: NonNullable<ProductionCompositionFacts["githubTransport"]> =
    options.githubTransport ?? {
      send: async () => ({ status: 404, body: {} }),
    };
  const program = await createProductionComposer({
    harnessVersionProbe: async () => ({
      status: "answered" as const,
      stdout: "opencode v2.3.2",
    }),
    ...(options.harnessSpawnRunner === undefined
      ? {}
      : { harnessSpawnRunner: options.harnessSpawnRunner }),
    environment,
    cwd: root,
    homeDirectory: host.home,
    workingName: BRAND.binaryName,
    processId: 4242,
    signalHost: { once: () => undefined, removeListener: () => undefined },
    repositoryFacts: { originUrl: "https://github.com/jaiship/fixture.git" },
    credentials,
    githubTransport: transport,
    clock: {
      nowMs: () => nowMs,
      nowIso: () => new Date(nowMs).toISOString(),
    },
  })(BRAND, { command: "contract", groupScoped: false });
  const commonDir = resolve(
    root,
    git(root, ["rev-parse", "--path-format=absolute", "--git-common-dir"]).trim(),
  );
  const coreExports = { ...deliveryCore } as typeof deliveryCore;
  const markerParserKey = "parseProjectIdentityMarker" as const;
  const stateRootKey = "projectStateRoot" as const;
  const marker = coreExports[markerParserKey](
    readFileSync(join(commonDir, "project-identity.json"), "utf8"),
  );
  if (marker === undefined) throw new Error("the project identity marker did not parse");
  const stateRoot = coreExports[stateRootKey](host.hostRoot, marker.cloneKey);
  mkdirSync(stateRoot, { recursive: true });
  let ordinal = 0;
  const run = async (
    argv: readonly string[],
    runOptions: { readonly environment?: Readonly<Record<string, string>> } = {},
  ): Promise<Run> => {
    const stdout = bufferSink();
    const stderr = bufferSink();
    ordinal += 1;
    const exitCode = await runEntrypoint(["--json", ...argv], {
      streams: { stdout, stderr },
      environment: { ...environment, ...runOptions.environment },
      declaredWorkingName: BRAND.binaryName,
      composeProgram: async () => program,
      clock: { now: () => nowMs },
      newRunId: () => `run-acceptance-${String(ordinal)}`,
    });
    const text = stdout.value.trim();
    const envelope = text.length === 0 ? undefined : (JSON.parse(text) as Record<string, unknown>);
    return {
      exitCode,
      ...(envelope === undefined ? {} : { envelope }),
      stdout: stdout.value,
      stderr: stderr.value,
    };
  };
  return {
    root,
    rootScope,
    folder: join(root, FOLDER),
    contractFile,
    eventsFile,
    brand: BRAND,
    host,
    stateRoot,
    program,
    setClock: (value) => {
      nowMs = value;
    },
    run,
  };
};

const buildProbe = async (options: ProbeOptions = {}): Promise<Probe> => {
  gitEnv();
  mkdirSync(APPROVED_BASE, { recursive: true });
  const workspace = mkdtempSync(join(APPROVED_BASE, "gh438-verification-evidence-"));
  const host = createHostFixture("ev", { brand: BRAND });
  cleanups.push(() => {
    rmSync(workspace, { recursive: true, force: true });
    host.dispose();
  });
  const root = createRepository(workspace, "checkout");
  git(root, ["branch", "-m", "main-tools"]);
  const config = options.config ?? DEFAULT_CONFIG;
  const packageJson = options.packageJson ?? DEFAULT_PACKAGE_JSON;
  const rawContract = options.contract ?? contractYaml();
  const contract =
    options.canonicalizeContract === false ? rawContract : canonicalContract(rawContract);
  const events = options.events ?? seededEvents(REF);
  writeTree(root, {
    ".jaiship/config.yaml": config,
    "package.json": packageJson,
    ".github/workflows/ci.yml": DEFAULT_CI,
    "doc/planning/concepts/id-prefix-register.yaml": readFileSync(
      join(process.cwd(), "doc/planning/concepts/id-prefix-register.yaml"),
      "utf8",
    ),
    [`${FOLDER}/chg-${REF}-contract.yaml`]: contract,
    [`${FOLDER}/chg-${REF}-pm-notes.yaml`]: PM_NOTES,
    [`${FOLDER}/events.jsonl`]: events,
    "src/value.ts": "export const value = () => 1;\n",
    ...options.baseFiles,
    ...Object.fromEntries(
      Object.entries(
        options.faultSets ?? { default: defaultFaultSet("default", "return 1", "return 2") },
      ).map(([name, text]) => [`.jaiship/mutation/${name}.yaml`, text]),
    ),
  });
  git(root, ["add", "-A"]);
  git(root, ["commit", "-m", "chore: seed the acceptance fixture\n\nRole: acceptance-author"]);
  git(root, ["checkout", "-b", BRANCH]);
  writeTree(root, options.branchFiles ?? {});
  if (options.branchFiles !== undefined && Object.keys(options.branchFiles).length > 0) {
    git(root, ["add", "-A"]);
    git(root, ["commit", "-m", "feat: land the candidate change"]);
  }
  return composeProbe(root, workspace, host, options);
};

const dataOf = (run: Run): Record<string, unknown> =>
  isRecord(run.envelope?.data) ? (run.envelope.data as Record<string, unknown>) : {};

const errorText = (run: Run): string =>
  [
    run.stdout,
    run.stderr,
    run.envelope?.error === undefined ? "" : JSON.stringify(run.envelope.error),
  ]
    .filter((part) => part.length > 0)
    .join("\n");

const fullText = (run: Run): string =>
  [run.stdout, run.stderr, run.envelope === undefined ? "" : JSON.stringify(run.envelope)]
    .filter((part) => part.length > 0)
    .join("\n");

const allStrings = (value: unknown, into: string[] = [], depth = 0): string[] => {
  if (depth > 20) return into;
  if (typeof value === "string") into.push(value);
  else if (Array.isArray(value)) {
    for (const item of value) allStrings(item, into, depth + 1);
  } else if (isRecord(value)) {
    for (const item of Object.values(value)) allStrings(item, into, depth + 1);
  }
  return into;
};

const valuesForKeys = (
  value: unknown,
  names: readonly string[],
  into: unknown[] = [],
  depth = 0,
): unknown[] => {
  if (depth > 20) return into;
  if (Array.isArray(value)) {
    for (const item of value) valuesForKeys(item, names, into, depth + 1);
  } else if (isRecord(value)) {
    for (const [key, item] of Object.entries(value)) {
      const normalized = key.toLowerCase();
      if (names.some((name) => normalized === name || normalized.includes(name))) {
        into.push(item);
      }
      valuesForKeys(item, names, into, depth + 1);
    }
  }
  return into;
};

const numberForKeys = (value: unknown, names: readonly string[]): number | undefined => {
  const values = valuesForKeys(value, names);
  for (const item of values) {
    if (typeof item === "number" && Number.isFinite(item)) return item;
  }
  return undefined;
};

type Counts = {
  readonly selected?: number;
  readonly executed?: number;
  readonly passed?: number;
  readonly failed?: number;
  readonly skipped?: number;
  readonly unexecuted?: number;
};

const countsOf = (payload: Record<string, unknown>): Counts => {
  const source = isRecord(payload.counts) ? payload.counts : payload;
  const selected = numberForKeys(source, ["selected"]);
  const executed = numberForKeys(source, ["executed"]);
  const passed = numberForKeys(source, ["passed"]);
  const failed = numberForKeys(source, ["failed"]);
  const skipped = numberForKeys(source, ["skipped"]);
  const unexecuted = numberForKeys(source, ["unexecuted"]);
  return {
    ...(selected === undefined ? {} : { selected }),
    ...(executed === undefined ? {} : { executed }),
    ...(passed === undefined ? {} : { passed }),
    ...(failed === undefined ? {} : { failed }),
    ...(skipped === undefined ? {} : { skipped }),
    ...(unexecuted === undefined ? {} : { unexecuted }),
  };
};

const statusOf = (payload: Record<string, unknown>): string => {
  const raw = payload.status;
  return typeof raw === "string" ? raw.toUpperCase() : "";
};

const redKindOf = (payload: Record<string, unknown>): string | undefined => {
  const raw = payload.redKind ?? payload.red_kind;
  return typeof raw === "string" ? raw.toLowerCase() : undefined;
};

const evidenceTextOf = (payload: Record<string, unknown>): string => {
  const raw = payload.evidence ?? payload.evidenceRef ?? payload.evidenceReference;
  if (typeof raw === "string") return raw;
  if (raw === undefined || raw === null) return "";
  return JSON.stringify(raw);
};

const readRawEvents = (file: string): Record<string, unknown>[] => {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as Record<string, unknown>);
};

const gateRunPayloads = (probe: Probe): Record<string, unknown>[] =>
  readRawEvents(probe.eventsFile)
    .filter((event) => event.kind === "gate.run")
    .map((event) => (isRecord(event.payload) ? event.payload : {}));

const lastGateRun = (probe: Probe): Record<string, unknown> => {
  const all = gateRunPayloads(probe);
  const last = all[all.length - 1];
  return last ?? {};
};

const findFactMet = (value: unknown, id: string): boolean | string | undefined => {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findFactMet(item, id);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  if (!isRecord(value)) return undefined;
  if (value.id === id && ("met" in value || "value" in value)) {
    const met = "met" in value ? value.met : value.value;
    if (typeof met === "boolean") return met;
    if (typeof met === "string") return met;
  }
  for (const item of Object.values(value)) {
    const found = findFactMet(item, id);
    if (found !== undefined) return found;
  }
  return undefined;
};

const HEAD = (root: string): string => git(root, ["rev-parse", "HEAD"]).trim();

const writeScratchFile = (probe: Probe, name: string, content: string | Buffer): string => {
  const path = join(probe.rootScope, name);
  writeFileSync(path, content);
  return path;
};

const walkFiles = (root: string, relative = ""): string[] => {
  const directory = relative.length === 0 ? root : join(root, relative);
  let entries: Dirent[];
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch {
    return [];
  }
  const results: string[] = [];
  for (const entry of entries) {
    const next = relative.length === 0 ? entry.name : `${relative}/${entry.name}`;
    if (entry.isDirectory()) results.push(...walkFiles(root, next));
    else results.push(next);
  }
  return results.sort();
};

const removeEvidenceBodies = (probe: Probe): void => {
  const vault = join(probe.stateRoot, "evidence");
  for (const relative of walkFiles(vault)) {
    rmSync(join(vault, relative), { force: true });
  }
};

const evidenceRefCandidates = (run: Run): string[] => {
  const data = dataOf(run);
  const prioritized = valuesForKeys(data, ["ref", "id", "digest", "hash", "evidence"]).flatMap(
    (value) => allStrings(value),
  );
  const all = allStrings(data);
  const ordered = [...prioritized, ...all];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of ordered) {
    const trimmed = item.trim();
    if (trimmed.length < 3 || trimmed === REF || seen.has(trimmed)) continue;
    if (/^\d+$/u.test(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
};

const runFirst = async (probe: Probe, variants: readonly (readonly string[])[]): Promise<Run> => {
  let last: Run | undefined;
  for (const argv of variants) {
    const run = await probe.run(argv);
    last = run;
    if (run.exitCode === 0) return run;
  }
  if (last !== undefined) return last;
  return probe.run(["evidence", "--help"]);
};

type EvidencePutOptions = {
  readonly role?: string;
  readonly kind?: string;
  readonly trust?: string;
  readonly summary?: string;
};

const putEvidence = async (
  probe: Probe,
  bodyFile: string,
  options: EvidencePutOptions = {},
): Promise<Run> => {
  const roles = options.role === undefined ? ["tool", undefined] : [options.role];
  const kind = options.kind ?? "test-execution";
  const summary = options.summary ?? "the acceptance body";
  const trustArgs =
    options.trust === undefined
      ? [[]]
      : [
          ["--trust", options.trust],
          ["--trust-level", options.trust],
        ];
  const variants: string[][] = [];
  for (const role of roles) {
    for (const trust of trustArgs) {
      const roleArgs = role === undefined ? [] : ["--role", role];
      variants.push([
        "evidence",
        "put",
        REF,
        "--kind",
        kind,
        ...roleArgs,
        "--summary",
        summary,
        ...trust,
        "--file",
        bodyFile,
      ]);
      variants.push([
        "evidence",
        "put",
        REF,
        "--file",
        bodyFile,
        "--kind",
        kind,
        ...roleArgs,
        "--summary",
        summary,
        ...trust,
      ]);
      variants.push(["evidence", "put", REF, bodyFile, "--kind", kind, ...roleArgs, ...trust]);
      variants.push(["evidence", "put", REF, "--from-file", bodyFile, ...roleArgs, ...trust]);
    }
  }
  return runFirst(probe, variants);
};

const showEvidence = async (probe: Probe, refs: readonly string[]): Promise<Run> => {
  const variants: string[][] = [
    ["evidence", "show", REF],
    ["evidence", "show", REF, "--role", "reviewer"],
    ["evidence", "list", REF],
  ];
  for (const ref of refs) {
    variants.push(["evidence", "show", REF, ref]);
    variants.push(["evidence", "show", ref, "--ref", REF]);
    variants.push(["evidence", "show", REF, "--ref", ref]);
  }
  return runFirst(probe, variants);
};

const listEvidence = async (probe: Probe): Promise<Run> =>
  runFirst(probe, [
    ["evidence", "list", REF],
    ["evidence", "list", REF, "--role", "reviewer"],
  ]);

const getEvidence = async (probe: Probe, refs: readonly string[]): Promise<Run> => {
  const variants: string[][] = [];
  for (const ref of refs) {
    variants.push(["evidence", "get", REF, ref]);
    variants.push(["evidence", "get", REF, "--ref", ref]);
    variants.push(["evidence", "get", ref, "--ref", REF]);
    variants.push(["evidence", "get", REF, ref, "--role", "reviewer"]);
    variants.push(["evidence", "get", REF, "--id", ref]);
  }
  return runFirst(probe, variants);
};

const keepEvidence = async (probe: Probe, refs: readonly string[], role: string): Promise<Run> => {
  const variants: string[][] = [];
  for (const ref of refs) {
    variants.push(["evidence", "keep", REF, ref, "--role", role]);
    variants.push(["evidence", "keep", ref, "--ref", REF, "--role", role]);
    variants.push(["evidence", "keep", REF, "--ref", ref, "--role", role]);
    variants.push(["evidence", "keep", REF, ref, "--role", role, "--pin"]);
  }
  return runFirst(probe, variants);
};

const bodyReturned = (run: Run, body: string): boolean => {
  if (run.exitCode !== 0) return false;
  const strings = allStrings(run.envelope ?? run.stdout);
  return strings.includes(body) || run.stdout.includes(body);
};

const valueFile = (returned: number): string => `export const value = () => ${String(returned)};\n`;

const valueTest = (expected: number, importPath = "../../src/value"): string =>
  [
    'import { expect, test } from "bun:test";',
    `import { value } from ${JSON.stringify(importPath)};`,
    `test("value", () => { expect(value()).toBe(${String(expected)}); });`,
    "",
  ].join("\n");

const errorRecordOf = (run: Run): Record<string, unknown> => ({
  error: run.envelope?.error,
});

const errorCode = (record: Record<string, unknown>): string | undefined => {
  const error = record.error;
  return isRecord(error) && typeof error.code === "string" ? error.code : undefined;
};

const runObligationWithRetry = async (
  probe: Probe,
  obligationId: string,
  resetBeforeAttempt?: () => void,
): Promise<Run> => {
  const baseArgs = ["obligation", "run", REF, "--leg", "candidate", "--id", obligationId];
  const direct = await probe.run(baseArgs);
  if (gateRunPayloads(probe).some((payload) => statusOf(payload) === "FLAKY")) return direct;
  const optionVariants = [
    [...baseArgs, "--attempts", "2"],
    [...baseArgs, "--retry", "1"],
    [...baseArgs, "--retries", "1"],
    [...baseArgs, "--max-attempts", "2"],
  ];
  for (const argv of optionVariants) {
    resetBeforeAttempt?.();
    const run = await probe.run(argv);
    if (gateRunPayloads(probe).some((payload) => statusOf(payload) === "FLAKY")) return run;
  }
  resetBeforeAttempt?.();
  await probe.run(baseArgs);
  return direct;
};

const writeFlakyScript = (probe: Probe, markerPath: string): string => {
  const script = [
    'import { existsSync, writeFileSync } from "node:fs";',
    `const marker = ${JSON.stringify(markerPath)};`,
    "if (!existsSync(marker)) {",
    '  writeFileSync(marker, "attempt-1\\n");',
    "  process.exit(1);",
    "}",
    "process.exit(0);",
    "",
  ].join("\n");
  const path = join(probe.root, "scripts", "flaky.ts");
  mkdirSync(join(probe.root, "scripts"), { recursive: true });
  writeFileSync(path, script, "utf8");
  git(probe.root, ["add", "scripts/flaky.ts"]);
  git(probe.root, ["commit", "-m", "feat: add the flaky probe"]);
  return path;
};

describe("GH-438 verification evidence acceptance", () => {
  test("AC-01 malformed and unpinned obligations are refused at write, lint and preflight", async () => {
    const validContract = contractYaml({
      criteria: [
        { id: "AC-01", statement: "the probe runs" },
        { id: "AC-02", statement: "the command runs" },
      ],
      obligations: [
        fullObligation(),
        commandObligation({ cite: "gate" }, { id: "PROOF-02", criterion: "AC-02" }),
      ],
      commands: [
        {
          name: "gate",
          spec: { argv: ["bun", "test", PROBE_TEST_PATH], cwd: ".", origin: "tool" },
        },
      ],
      phases: [
        {
          ...(defaultPhases(false)[0] ?? {
            id: "PH-01",
            title: "Deliver the probe",
            goal: "the probe lands",
            criteria: ["AC-01"],
            paths: ["src/value.ts"],
            steps: [{ id: "PH-01-S01", action: "Write the probe", verify: [{ cite: "gate" }] }],
            verify: [{ cite: "gate" }],
            dependsOn: [],
          }),
          criteria: ["AC-01", "AC-02"],
        },
      ],
    });
    const writeProbe = await buildProbe({
      contract: contractYaml({ obligations: [fullObligation()] }),
    });
    const seedHead = HEAD(writeProbe.root);
    const validPath = writeScratchFile(writeProbe, "valid-contract.yaml", validContract);
    const valid = await writeProbe.run([
      "contract",
      "set",
      REF,
      "--from-file",
      validPath,
      "--role",
      "contract-author",
    ]);
    expect(errorCode(errorRecordOf(valid))).toBeUndefined();
    expect(valid.exitCode).toBe(0);
    expect(dataOf(valid).arm).toBe("contract");
    expect(readFileSync(writeProbe.contractFile, "utf8")).toContain("PROOF-02");
    git(writeProbe.root, ["reset", "--hard", seedHead]);

    const fields = [
      "observable",
      "predicate",
      "method",
      "notProven",
      "expectedOnBase",
      "requiredForMerge",
    ] as const;
    const cases: {
      readonly field: string;
      readonly mode: "absent" | "empty";
      readonly item: Record<string, unknown>;
    }[] = [];
    for (const field of fields) {
      const absent: Record<string, unknown> = fullObligation();
      delete absent[field];
      cases.push({ field, mode: "absent", item: absent });
      if (field !== "requiredForMerge") {
        cases.push({ field, mode: "empty", item: fullObligation({ [field]: "" }) });
      }
    }
    cases.push({
      field: "command",
      mode: "absent",
      item: fullObligation({ method: "command", command: undefined }),
    });
    cases.push({
      field: "test",
      mode: "absent",
      item: fullObligation({ method: "test", test: undefined }),
    });
    for (const entry of cases) {
      git(writeProbe.root, ["reset", "--hard", seedHead]);
      git(writeProbe.root, ["clean", "-fd"]);
      const contractBefore = readFileSync(writeProbe.contractFile, "utf8");
      const eventsBefore = readFileSync(writeProbe.eventsFile, "utf8");
      const headBefore = HEAD(writeProbe.root);
      const formPath = writeScratchFile(
        writeProbe,
        `invalid-${entry.field}-${entry.mode}.yaml`,
        contractYaml({ obligations: [entry.item] }),
      );
      const outcome = await writeProbe.run([
        "contract",
        "set",
        REF,
        "--from-file",
        formPath,
        "--role",
        "contract-author",
      ]);
      expect(outcome.exitCode).not.toBe(0);
      expect(["change.schema.invalid", "change.obligation.unpinned"]).toContain(
        errorCode(errorRecordOf(outcome)) ?? "",
      );
      const text = fullText(outcome);
      expect(text).toContain(entry.field);
      expect(text).toContain("PROOF-01");
      expect(readFileSync(writeProbe.contractFile, "utf8")).toBe(contractBefore);
      expect(readFileSync(writeProbe.eventsFile, "utf8")).toBe(eventsBefore);
      expect(HEAD(writeProbe.root)).toBe(headBefore);
    }

    const unpinned: Record<string, unknown> = fullObligation();
    delete unpinned.requiredForMerge;
    const probe = await buildProbe({
      contract: contractYaml({ obligations: [unpinned] }),
      canonicalizeContract: false,
    });
    const lint = await probe.run(["lint", "change", REF]);
    expect(lint.exitCode).not.toBe(0);
    expect(errorText(lint)).toContain("requiredForMerge");
    expect(errorText(lint)).toContain("PROOF-01");
    expect(readRawEvents(probe.eventsFile)).toHaveLength(8);
    const preflight = await probe.run(["preflight", REF]);
    expect(preflight.exitCode).not.toBe(0);
    expect(errorText(preflight)).toContain("requiredForMerge");
    expect(errorText(preflight)).toContain("PROOF-01");
  }, 180_000);

  test("AC-02 base and candidate legs record the complete run fields and go stale", async () => {
    const probe = await buildProbe({
      branchFiles: {
        "src/value.ts": valueFile(2),
        [PROBE_TEST_PATH]: valueTest(2),
      },
    });
    const candidateSha = HEAD(probe.root);
    const baseRun = await probe.run([
      "obligation",
      "run",
      REF,
      "--leg",
      "base",
      "--scope",
      "acceptance",
    ]);
    expect(baseRun.exitCode).toBe(0);
    const basePayload = lastGateRun(probe);
    expect(basePayload.leg).toBe("base");
    expect(String(basePayload.subject ?? "")).toContain("PROOF-01");
    expect(statusOf(basePayload)).toBe("FAIL");
    expect(redKindOf(basePayload)).toBe("assertion-failure");
    const baseCounts = countsOf(basePayload);
    expect(baseCounts.selected).toBeGreaterThanOrEqual(1);
    expect(baseCounts.executed).toBeGreaterThanOrEqual(1);
    expect(baseCounts.failed).toBeGreaterThanOrEqual(1);
    expect(baseCounts.passed).toBe(0);
    expect(baseCounts.skipped).toBeGreaterThanOrEqual(0);
    expect(String(basePayload.tree ?? "").length).toBeGreaterThan(0);
    expect(JSON.stringify(basePayload.command ?? "").length).toBeGreaterThan(2);
    expect(typeof basePayload.durationMs).toBe("number");
    expect(JSON.stringify(basePayload.environment ?? "").length).toBeGreaterThan(2);
    expect(evidenceTextOf(basePayload).length).toBeGreaterThan(2);
    expect(`${fullText(baseRun)}\n${JSON.stringify(basePayload)}`).toContain(candidateSha);

    const candidateRun = await probe.run([
      "obligation",
      "run",
      REF,
      "--leg",
      "candidate",
      "--scope",
      "acceptance",
    ]);
    expect(candidateRun.exitCode).toBe(0);
    const candidatePayload = lastGateRun(probe);
    expect(candidatePayload.leg).toBe("candidate");
    expect(statusOf(candidatePayload)).toBe("PASS");
    expect(redKindOf(candidatePayload)).toBeUndefined();
    const candidateCounts = countsOf(candidatePayload);
    expect(candidateCounts.selected).toBeGreaterThanOrEqual(1);
    expect(candidateCounts.executed).toBe(candidateCounts.selected);
    expect(candidateCounts.passed).toBe(candidateCounts.executed);
    expect(candidateCounts.failed).toBe(0);
    expect(candidateCounts.skipped).toBe(0);
    expect(typeof candidatePayload.durationMs).toBe("number");
    expect(JSON.stringify(candidatePayload.environment ?? "").length).toBeGreaterThan(2);
    expect(evidenceTextOf(candidatePayload).length).toBeGreaterThan(2);
    expect(`${fullText(candidateRun)}\n${JSON.stringify(candidatePayload)}`).toContain(
      candidateSha,
    );
    expect(existsSync(join(probe.stateRoot, "evidence"))).toBe(true);

    // A changed candidate makes the candidate run stale in the DoD guard.
    git(probe.root, ["commit", "--allow-empty", "-m", "feat: move the candidate"]);
    const staleCandidate = await probe.run(["workflow", "status", REF]);
    expect(staleCandidate.exitCode).toBe(0);
    expect(findFactMet(dataOf(staleCandidate), "criteriaProved")).toBe(false);
    expect(fullText(staleCandidate)).toContain("PROOF-01");
    expect(fullText(staleCandidate).toLowerCase()).toContain("stale");

    // A moved merge base makes the base leg stale.
    const baseProbe = await buildProbe({
      branchFiles: {
        "src/value.ts": valueFile(2),
        [PROBE_TEST_PATH]: valueTest(2),
      },
    });
    const baseOnly = await baseProbe.run([
      "obligation",
      "run",
      REF,
      "--leg",
      "base",
      "--scope",
      "acceptance",
    ]);
    expect(baseOnly.exitCode).toBe(0);
    git(baseProbe.root, ["checkout", "main-tools"]);
    writeFileSync(join(baseProbe.root, "BASE_MOVED.md"), "the base moved\n", "utf8");
    git(baseProbe.root, ["add", "BASE_MOVED.md"]);
    git(baseProbe.root, ["commit", "-m", "chore: move the base"]);
    git(baseProbe.root, ["checkout", BRANCH]);
    const movedBase = await baseProbe.run(["workflow", "status", REF]);
    expect(movedBase.exitCode).toBe(0);
    expect(findFactMet(dataOf(movedBase), "criteriaProved")).toBe(false);
    expect(fullText(movedBase)).toContain("PROOF-01");
    expect(fullText(movedBase).toLowerCase()).toContain("stale");
  }, 180_000);

  test("AC-03 statuses and red kinds distinguish harness errors, assertions and retries", async () => {
    // selected 5, executed 4, passed 4, skipped 1, exit 0 -> ERROR harness-error.
    const partial = await buildProbe({
      branchFiles: {
        "src/value.ts": valueFile(2),
        [PROBE_TEST_PATH]: [
          'import { expect, test } from "bun:test";',
          'import { value } from "../../src/value";',
          'test("one", () => { expect(value()).toBe(2); });',
          'test("two", () => { expect(value()).toBe(2); });',
          'test("three", () => { expect(value()).toBe(2); });',
          'test("four", () => { expect(value()).toBe(2); });',
          'test.skip("skipped", () => { expect(value()).toBe(2); });',
          "",
        ].join("\n"),
      },
    });
    const partialRun = await partial.run([
      "obligation",
      "run",
      REF,
      "--leg",
      "candidate",
      "--scope",
      "acceptance",
    ]);
    expect(partialRun.exitCode).toBe(0);
    const partialPayload = lastGateRun(partial);
    expect(statusOf(partialPayload)).toBe("ERROR");
    expect(redKindOf(partialPayload)).toBe("harness-error");
    const partialCounts = countsOf(partialPayload);
    expect(partialCounts.selected).toBe(5);
    expect(partialCounts.executed).toBe(4);
    expect(partialCounts.passed).toBe(4);
    expect(partialCounts.failed).toBe(0);
    expect(partialCounts.skipped === 1 || partialCounts.unexecuted === 1).toBe(true);
    expect(fullText(partialRun).toLowerCase()).toMatch(/unexecuted|not executed/u);

    // selected 0, executed 0, exit 0 -> SKIPPED with zero-execution reason.
    const empty = await buildProbe({
      branchFiles: {
        [PROBE_TEST_PATH]: "// no tests declared in this fixture\n",
      },
    });
    const emptyRun = await empty.run([
      "obligation",
      "run",
      REF,
      "--leg",
      "candidate",
      "--scope",
      "acceptance",
    ]);
    expect(emptyRun.exitCode).toBe(0);
    const emptyPayload = lastGateRun(empty);
    expect(statusOf(emptyPayload)).toBe("SKIPPED");
    expect(countsOf(emptyPayload)).toMatchObject({ selected: 0, executed: 0 });
    const emptyText = `${fullText(emptyRun)}\n${JSON.stringify(emptyPayload)}`.toLowerCase();
    expect(emptyText).toContain("zero");
    expect(emptyText).toContain("execut");

    // missing symbol on the base leg: branch adds an export the base lacks.
    const missingSymbol = await buildProbe({
      branchFiles: {
        "src/value.ts": `${valueFile(2)}export const branchOnly = () => 2;\n`,
        [PROBE_TEST_PATH]: [
          'import { expect, test } from "bun:test";',
          'import { branchOnly } from "../../src/value";',
          'test("branch symbol", () => { expect(branchOnly()).toBe(2); });',
          "",
        ].join("\n"),
      },
    });
    const missingSymbolRun = await missingSymbol.run([
      "obligation",
      "run",
      REF,
      "--leg",
      "base",
      "--scope",
      "acceptance",
    ]);
    expect(missingSymbolRun.exitCode).toBe(0);
    const missingSymbolPayload = lastGateRun(missingSymbol);
    expect(statusOf(missingSymbolPayload)).toBe("ERROR");
    expect(redKindOf(missingSymbolPayload)).toBe("missing-symbol");

    // unresolved import on the base leg: the module exists only on the branch.
    const unresolved = await buildProbe({
      branchFiles: {
        "src/branch.ts": valueFile(2),
        [PROBE_TEST_PATH]: [
          'import { expect, test } from "bun:test";',
          'import { value } from "../src/branch";',
          'test("branch module", () => { expect(value()).toBe(2); });',
          "",
        ].join("\n"),
      },
    });
    const unresolvedRun = await unresolved.run([
      "obligation",
      "run",
      REF,
      "--leg",
      "base",
      "--scope",
      "acceptance",
    ]);
    expect(unresolvedRun.exitCode).toBe(0);
    const unresolvedPayload = lastGateRun(unresolved);
    expect(statusOf(unresolvedPayload)).toBe("ERROR");
    expect(redKindOf(unresolvedPayload)).toBe("unresolved-import");

    // harness failure before an assertion -> ERROR with harness-error or environment.
    const harnessError = await buildProbe({
      branchFiles: {
        "src/value.ts": valueFile(2),
        [PROBE_TEST_PATH]: [
          'import { beforeAll, expect, test } from "bun:test";',
          'import { value } from "../../src/value";',
          'beforeAll(() => { throw new Error("fixture setup failed"); });',
          'test("never runs", () => { expect(value()).toBe(2); });',
          "",
        ].join("\n"),
      },
    });
    const harnessRun = await harnessError.run([
      "obligation",
      "run",
      REF,
      "--leg",
      "candidate",
      "--scope",
      "acceptance",
    ]);
    expect(harnessRun.exitCode).toBe(0);
    const harnessPayload = lastGateRun(harnessError);
    expect(statusOf(harnessPayload)).toBe("ERROR");
    expect(["harness-error", "environment"]).toContain(redKindOf(harnessPayload) ?? "");

    // assertion failure on the base leg -> FAIL with redKind assertion-failure.
    const assertion = await buildProbe({
      branchFiles: {
        "src/value.ts": valueFile(2),
        [PROBE_TEST_PATH]: valueTest(2),
      },
    });
    const assertionRun = await assertion.run([
      "obligation",
      "run",
      REF,
      "--leg",
      "base",
      "--scope",
      "acceptance",
    ]);
    expect(assertionRun.exitCode).toBe(0);
    const assertionPayload = lastGateRun(assertion);
    expect(statusOf(assertionPayload)).toBe("FAIL");
    expect(redKindOf(assertionPayload)).toBe("assertion-failure");

    // FAIL then PASS -> FLAKY and the earlier failure is retained.
    const flaky = await buildProbe({
      branchFiles: {
        [PROBE_TEST_PATH]: "// replaced below with the flaky probe\n",
      },
    });
    const marker = join(flaky.rootScope, "flaky-marker.txt");
    const flakyScript = writeFlakyScript(flaky, marker);
    const flakyContract = contractYaml({
      obligations: [
        commandObligation({
          argv: ["bun", "run", "scripts/flaky.ts"],
          cwd: ".",
          origin: "tool",
        }),
      ],
      tests: [],
    });
    writeFileSync(flaky.contractFile, canonicalContract(flakyContract), "utf8");
    git(flaky.root, ["add", "-A"]);
    git(flaky.root, ["commit", "-m", "chore: use the flaky command"]);
    const flakyRun = await runObligationWithRetry(flaky, "PROOF-01", () => {
      if (existsSync(marker)) rmSync(marker);
    });
    expect(flakyRun.exitCode).toBe(0);
    const flakyPayload = lastGateRun(flaky);
    expect(statusOf(flakyPayload)).toBe("FLAKY");
    expect(existsSync(marker)).toBe(true);
    expect(existsSync(flakyScript)).toBe(true);
    const flakyText =
      `${fullText(flakyRun)}\n${JSON.stringify(gateRunPayloads(flaky))}`.toLowerCase();
    expect(flakyText).toContain("fail");
    expect(flakyText).toContain("attempt");

    // another tree/obligation/watchlist/environment -> STALE.
    const stale = await buildProbe({
      branchFiles: {
        "src/value.ts": valueFile(2),
        [PROBE_TEST_PATH]: valueTest(2),
      },
    });
    const passed = await stale.run([
      "obligation",
      "run",
      REF,
      "--leg",
      "candidate",
      "--scope",
      "acceptance",
    ]);
    expect(passed.exitCode).toBe(0);
    expect(statusOf(lastGateRun(stale))).toBe("PASS");
    git(stale.root, ["commit", "--allow-empty", "-m", "feat: another candidate"]);
    const staleStatus = await stale.run(["workflow", "status", REF]);
    expect(staleStatus.exitCode).toBe(0);
    expect(findFactMet(dataOf(staleStatus), "criteriaProved")).toBe(false);
    expect(fullText(staleStatus).toLowerCase()).toContain("stale");
  }, 180_000);

  test("AC-04 waivers are audited, shown open and expire into unproven", async () => {
    const probe = await buildProbe();
    const eventsBefore = readRawEvents(probe.eventsFile).length;
    const missingReason = await probe.run([
      "blockers",
      "answer",
      REF,
      "PROOF-01",
      "--waiver",
      "--expires",
      "2026-12-30",
      "--role",
      "owner",
    ]);
    expect(missingReason.exitCode).not.toBe(0);
    expect(readRawEvents(probe.eventsFile)).toHaveLength(eventsBefore);
    const missingExpiry = await probe.run([
      "blockers",
      "answer",
      REF,
      "PROOF-01",
      "--waiver",
      "--reason",
      "accepted risk",
      "--role",
      "owner",
    ]);
    expect(missingExpiry.exitCode).not.toBe(0);
    expect(readRawEvents(probe.eventsFile)).toHaveLength(eventsBefore);
    const missingApprover = await probe.run([
      "blockers",
      "answer",
      REF,
      "PROOF-01",
      "--waiver",
      "--reason",
      "accepted risk",
      "--expires",
      "2026-12-30",
    ]);
    expect(missingApprover.exitCode).not.toBe(0);
    expect(readRawEvents(probe.eventsFile)).toHaveLength(eventsBefore);
    const unauthorized = await probe.run([
      "blockers",
      "answer",
      REF,
      "PROOF-01",
      "--waiver",
      "--reason",
      "accepted risk",
      "--expires",
      "2026-12-30",
      "--role",
      "coder",
    ]);
    expect(unauthorized.exitCode).not.toBe(0);
    expect(readRawEvents(probe.eventsFile)).toHaveLength(eventsBefore);

    let approved: Run | undefined;
    let approverRole = "";
    for (const role of ["owner", "pm", "ceo"]) {
      const attempt = await probe.run([
        "blockers",
        "answer",
        REF,
        "PROOF-01",
        "--waiver",
        "--reason",
        "accepted risk for the probe",
        "--expires",
        "2026-12-30",
        "--role",
        role,
      ]);
      if (attempt.exitCode === 0) {
        approved = attempt;
        approverRole = role;
        break;
      }
    }
    expect(approved?.exitCode).toBe(0);
    const waiverPayloads = gateRunPayloads(probe).filter(
      (payload) => statusOf(payload) === "WAIVED",
    );
    expect(waiverPayloads.length).toBeGreaterThan(0);
    const waiverPayload = waiverPayloads[waiverPayloads.length - 1] ?? {};
    const waiverObject = isRecord(waiverPayload.waiver)
      ? waiverPayload.waiver
      : isRecord(waiverPayload.waiverReason) || isRecord(waiverPayload.reason)
        ? waiverPayload
        : waiverPayload;
    const waiverText = JSON.stringify(waiverPayload);
    expect(statusOf(waiverPayload)).toBe("WAIVED");
    expect(statusOf(waiverPayload)).not.toBe("PASS");
    expect(waiverText).toContain("accepted risk for the probe");
    expect(waiverText).toContain("2026-12-30");
    expect(waiverText).toContain(approverRole);
    expect(JSON.stringify(waiverObject)).toContain("accepted risk for the probe");

    const dod = await probe.run(["review", "finding", "list", REF]);
    expect(dod.exitCode).toBe(0);
    const dodText = JSON.stringify(dataOf(dod));
    expect(dodText.toLowerCase()).toContain("waiv");
    expect(dodText).toContain("accepted risk for the probe");
    expect(dodText).toContain("2026-12-30");
    expect(dodText).toContain(approverRole);
    expect(dodText).not.toMatch(/"status"\s*:\s*"PASS"/u);

    // Past expiry the waiver leaves the obligation unproven.
    probe.setClock(Date.parse("2027-01-05T10:00:00.000Z"));
    const expiredStatus = await probe.run(["workflow", "status", REF]);
    expect(expiredStatus.exitCode).toBe(0);
    expect(findFactMet(dataOf(expiredStatus), "criteriaProved")).toBe(false);
    expect(fullText(expiredStatus)).toContain("PROOF-01");
    expect(fullText(expiredStatus).toLowerCase()).toMatch(/expir|waiv/u);
  }, 180_000);

  test("AC-05 watchlist touches reach the reviewer and CI/test config opens an owner gate", async () => {
    const watchlistProbe = await buildProbe({
      baseFiles: {
        "tests/acceptance/helper.ts": "export const helper = () => 2;\n",
        [PROBE_TEST_PATH]: [
          'import { expect, test } from "bun:test";',
          'import { helper } from "./helper";',
          'test("helper", () => { expect(helper()).toBe(2); });',
          "",
        ].join("\n"),
      },
      branchFiles: {
        "src/value.ts": valueFile(2),
        "tests/acceptance/helper.ts": "export const helper = () => 2; // touched\n",
      },
    });
    const bundle = await watchlistProbe.run([
      "context",
      "bundle",
      REF,
      "--for",
      "reviewer",
      "--ref",
      REF,
    ]);
    expect(bundle.exitCode).toBe(0);
    const bundleText = fullText(bundle);
    expect(bundleText).toContain("PROOF-01");
    expect(bundleText).toContain("tests/acceptance/helper.ts");

    const ciProbe = await buildProbe({
      baseFiles: {
        "tests/acceptance/helper.ts": "export const helper = () => 2;\n",
        [PROBE_TEST_PATH]: [
          'import { expect, test } from "bun:test";',
          'import { helper } from "./helper";',
          'test("helper", () => { expect(helper()).toBe(2); });',
          "",
        ].join("\n"),
      },
      branchFiles: {
        "src/value.ts": valueFile(2),
        ".github/workflows/ci.yml": `${DEFAULT_CI}# the CI workflow is touched by the change\n`,
      },
    });
    const ciBundle = await ciProbe.run([
      "context",
      "bundle",
      REF,
      "--for",
      "reviewer",
      "--ref",
      REF,
    ]);
    expect(ciBundle.exitCode).toBe(0);
    expect(fullText(ciBundle)).toContain("PROOF-01");
    expect(fullText(ciBundle)).toContain(".github/workflows/ci.yml");
    const synced = await ciProbe.run(["blockers", "sync", REF]);
    expect(synced.exitCode).toBe(0);
    const listed = await ciProbe.run(["blockers", "list", REF]);
    expect(listed.exitCode).toBe(0);
    const listedData = dataOf(listed);
    const listedText = JSON.stringify(listedData);
    expect(listedText).toContain(".github/workflows/ci.yml");
    expect(listedText.toLowerCase()).toContain("owner");
    const ranked = Array.isArray(listedData.ranked) ? listedData.ranked : [];
    const firstRanked = ranked.find((item) => isRecord(item) && typeof item.ref === "number");
    expect(isRecord(firstRanked)).toBe(true);
    const gateRef = isRecord(firstRanked) ? String(firstRanked.ref) : "1";
    const answered = await ciProbe.run([
      "blockers",
      "answer",
      REF,
      gateRef,
      "--text",
      "owner signed the CI watchlist gate",
    ]);
    expect(answered.exitCode).toBe(0);
    const after = await ciProbe.run(["blockers", "list", REF]);
    expect(after.exitCode).toBe(0);
    const afterText = JSON.stringify(dataOf(after));
    expect(afterText).not.toContain(".github/workflows/ci.yml");
    const events = readRawEvents(ciProbe.eventsFile);
    expect(events.length).toBeGreaterThan(8);
    expect(JSON.stringify(events)).toContain("owner signed the CI watchlist gate");
  }, 180_000);

  test("AC-06 mutation and removal run in a copy, record gate.run and flag survived mutations", async () => {
    const probe = await buildProbe({
      config: DEFAULT_CONFIG,
      branchFiles: {
        "src/value.ts": valueFile(2),
        "src/value.test.ts": valueTest(2, "./value"),
      },
      faultSets: {
        default: defaultFaultSet("default", "() => 2", "() => 1"),
        noop: defaultFaultSet("noop", "() => 2", "() => 2 /* survived */"),
      },
      contract: contractYaml({
        obligations: [commandObligation({ cite: "gate" })],
        tests: [],
        commands: [
          {
            name: "gate",
            spec: { argv: ["bun", "test", "src/value.test.ts"], cwd: ".", origin: "tool" },
          },
        ],
      }),
    });
    const contractBefore = readFileSync(probe.contractFile, "utf8");
    const sourceBefore = readFileSync(join(probe.root, "src/value.ts"), "utf8");
    const testBefore = readFileSync(join(probe.root, "src/value.test.ts"), "utf8");
    const capsuleEventsPath = `${FOLDER}/events.jsonl`;
    const nonAuditStatusPaths = (): string[] =>
      git(probe.root, ["status", "--porcelain"])
        .split("\n")
        .filter((line) => line.trim().length > 0)
        .map((line) => line.slice(3).trim())
        .filter((path) => path !== capsuleEventsPath);
    const statusBefore = nonAuditStatusPaths();
    const eventsBefore = readRawEvents(probe.eventsFile).length;
    const assertSourcePathsUnchanged = (): void => {
      expect(readFileSync(probe.contractFile, "utf8")).toBe(contractBefore);
      expect(readFileSync(join(probe.root, "src/value.ts"), "utf8")).toBe(sourceBefore);
      expect(readFileSync(join(probe.root, "src/value.test.ts"), "utf8")).toBe(testBefore);
      expect(nonAuditStatusPaths()).toEqual(statusBefore);
    };
    const killed = await probe.run([
      "obligation",
      "mutate",
      REF,
      "--id",
      "PROOF-01",
      "--fault-set",
      "default",
      "--role",
      "reviewer",
    ]);
    expect(killed.exitCode).toBe(0);
    const killedPayload = lastGateRun(probe);
    expect(killedPayload.leg).toBe("mutant");
    expect(evidenceTextOf(killedPayload).length).toBeGreaterThan(2);
    expect(String(dataOf(killed).status ?? killedPayload.status ?? "").toLowerCase()).toContain(
      "killed",
    );
    assertSourcePathsUnchanged();
    const eventsAfterKilled = readRawEvents(probe.eventsFile);
    expect(eventsAfterKilled.length).toBeGreaterThan(eventsBefore);
    const killedAppended = eventsAfterKilled.slice(eventsBefore);
    expect(killedAppended.some((event) => event.kind === "gate.run")).toBe(true);

    const survived = await probe.run([
      "obligation",
      "mutate",
      REF,
      "--id",
      "PROOF-01",
      "--fault-set",
      "noop",
      "--role",
      "reviewer",
    ]);
    expect(survived.exitCode).toBe(0);
    const survivedPayload = lastGateRun(probe);
    expect(survivedPayload.leg).toBe("mutant");
    expect(evidenceTextOf(survivedPayload).length).toBeGreaterThan(2);
    const findings = await probe.run(["review", "finding", "list", REF]);
    expect(findings.exitCode).toBe(0);
    const findingsData = dataOf(findings);
    const findingList = Array.isArray(findingsData.findings) ? findingsData.findings : [];
    const coverage = findingList.find((item) => isRecord(item) && item.category === "coverage");
    expect(isRecord(coverage)).toBe(true);
    expect(isRecord(coverage) ? coverage.materiality : undefined).toBe("material");
    expect(JSON.stringify(coverage)).toContain("PROOF-01");
    assertSourcePathsUnchanged();
    const eventsAfterSurvived = readRawEvents(probe.eventsFile);
    expect(eventsAfterSurvived.length).toBeGreaterThan(eventsAfterKilled.length);
    const survivedAppended = eventsAfterSurvived.slice(eventsAfterKilled.length);
    expect(survivedAppended.some((event) => event.kind === "gate.run")).toBe(true);
    expect(survivedAppended.some((event) => event.kind === "review.finding")).toBe(true);
    const capsuleParsed = deliveryCore.parseCapsuleEvents(readFileSync(probe.eventsFile, "utf8"));
    expect(capsuleParsed.ok).toBe(true);

    const removal = await probe.run([
      "obligation",
      "mutate",
      REF,
      "--id",
      "PROOF-01",
      "--removal",
      "--role",
      "reviewer",
    ]);
    expect(removal.exitCode).toBe(0);
    const removalPayload = lastGateRun(probe);
    expect(removalPayload.leg).toBe("mutant");
    expect(evidenceTextOf(removalPayload).length).toBeGreaterThan(2);
    assertSourcePathsUnchanged();
    const eventsAfterRemoval = readRawEvents(probe.eventsFile);
    expect(eventsAfterRemoval.length).toBeGreaterThan(eventsAfterSurvived.length);
    const removalAppended = eventsAfterRemoval.slice(eventsAfterSurvived.length);
    expect(removalAppended.some((event) => event.kind === "gate.run")).toBe(true);
  }, 180_000);

  test("AC-07 definition of done reads recorded statuses, missing bodies and the base leg", async () => {
    const runBoth = async (files: Readonly<Record<string, string>>): Promise<Probe> => {
      const probe = await buildProbe({
        branchFiles: { "src/value.ts": valueFile(2), ...files },
      });
      const base = await probe.run([
        "obligation",
        "run",
        REF,
        "--leg",
        "base",
        "--scope",
        "acceptance",
      ]);
      expect(base.exitCode).toBe(0);
      const candidate = await probe.run([
        "obligation",
        "run",
        REF,
        "--leg",
        "candidate",
        "--scope",
        "acceptance",
      ]);
      expect(candidate.exitCode).toBe(0);
      return probe;
    };

    const passing = await runBoth({ [PROBE_TEST_PATH]: valueTest(2) });
    const passingStatus = await passing.run(["workflow", "status", REF]);
    expect(passingStatus.exitCode).toBe(0);
    expect(findFactMet(dataOf(passingStatus), "criteriaProved")).toBe(true);
    const passingDod = await passing.run(["review", "finding", "list", REF]);
    expect(passingDod.exitCode).toBe(0);
    expect(JSON.stringify(dataOf(passingDod))).toContain("PROOF-01");

    const failing = await buildProbe({
      branchFiles: {
        "src/value.ts": valueFile(2),
        [PROBE_TEST_PATH]: valueTest(3),
      },
    });
    const failRun = await failing.run([
      "obligation",
      "run",
      REF,
      "--leg",
      "candidate",
      "--scope",
      "acceptance",
    ]);
    expect(failRun.exitCode).toBe(0);
    const failStatus = await failing.run(["workflow", "status", REF]);
    expect(failStatus.exitCode).toBe(0);
    expect(findFactMet(dataOf(failStatus), "criteriaProved")).toBe(false);
    expect(fullText(failStatus)).toContain("PROOF-01");
    expect(fullText(failStatus).toLowerCase()).toContain("fail");

    const skipped = await buildProbe({
      branchFiles: { [PROBE_TEST_PATH]: "// no tests declared\n" },
    });
    const skippedRun = await skipped.run([
      "obligation",
      "run",
      REF,
      "--leg",
      "candidate",
      "--scope",
      "acceptance",
    ]);
    expect(skippedRun.exitCode).toBe(0);
    expect(statusOf(lastGateRun(skipped))).toBe("SKIPPED");
    const skippedStatus = await skipped.run(["workflow", "status", REF]);
    expect(skippedStatus.exitCode).toBe(0);
    expect(findFactMet(dataOf(skippedStatus), "criteriaProved")).toBe(false);
    expect(fullText(skippedStatus)).toContain("PROOF-01");
    expect(fullText(skippedStatus).toLowerCase()).toMatch(/skip|zero/u);

    const errorProbe = await buildProbe({
      branchFiles: {
        "src/value.ts": valueFile(2),
        [PROBE_TEST_PATH]: [
          'import { beforeAll, expect, test } from "bun:test";',
          'import { value } from "../../src/value";',
          'beforeAll(() => { throw new Error("fixture setup failed"); });',
          'test("never runs", () => { expect(value()).toBe(2); });',
          "",
        ].join("\n"),
      },
    });
    const errorRun = await errorProbe.run([
      "obligation",
      "run",
      REF,
      "--leg",
      "candidate",
      "--scope",
      "acceptance",
    ]);
    expect(errorRun.exitCode).toBe(0);
    expect(statusOf(lastGateRun(errorProbe))).toBe("ERROR");
    const errorStatus = await errorProbe.run(["workflow", "status", REF]);
    expect(errorStatus.exitCode).toBe(0);
    expect(findFactMet(dataOf(errorStatus), "criteriaProved")).toBe(false);
    expect(fullText(errorStatus)).toContain("PROOF-01");
    expect(fullText(errorStatus).toLowerCase()).toMatch(/error|harness|fixture/u);

    const missingBody = await runBoth({ [PROBE_TEST_PATH]: valueTest(2) });
    removeEvidenceBodies(missingBody);
    const missingStatus = await missingBody.run(["workflow", "status", REF]);
    expect(missingStatus.exitCode).toBe(0);
    expect(findFactMet(dataOf(missingStatus), "criteriaProved")).toBe(false);
    expect(fullText(missingStatus)).toContain("PROOF-01");
    expect(fullText(missingStatus).toLowerCase()).toMatch(/missing|absent|body/u);

    const staleBody = await runBoth({ [PROBE_TEST_PATH]: valueTest(2) });
    git(staleBody.root, ["commit", "--allow-empty", "-m", "feat: move after the run"]);
    const staleStatus = await staleBody.run(["workflow", "status", REF]);
    expect(staleStatus.exitCode).toBe(0);
    expect(findFactMet(dataOf(staleStatus), "criteriaProved")).toBe(false);
    expect(fullText(staleStatus).toLowerCase()).toContain("stale");

    // The unattempted base leg is shown with its reason, never silently accepted.
    const orphanWorkspace = mkdtempSync(join(APPROVED_BASE, "gh438-orphan-"));
    const orphanHost = createHostFixture("orphan", { brand: BRAND });
    cleanups.push(() => {
      rmSync(orphanWorkspace, { recursive: true, force: true });
      orphanHost.dispose();
    });
    const orphanRoot = createRepository(orphanWorkspace, "checkout");
    git(orphanRoot, ["branch", "-m", "main-tools"]);
    writeTree(orphanRoot, {
      ".jaiship/config.yaml": DEFAULT_CONFIG,
      "package.json": DEFAULT_PACKAGE_JSON,
      [`${FOLDER}/chg-${REF}-contract.yaml`]: contractYaml(),
      [`${FOLDER}/chg-${REF}-pm-notes.yaml`]: PM_NOTES,
      [`${FOLDER}/events.jsonl`]: seededEvents(REF),
      "doc/planning/concepts/id-prefix-register.yaml": readFileSync(
        join(process.cwd(), "doc/planning/concepts/id-prefix-register.yaml"),
        "utf8",
      ),
      "src/value.ts": valueFile(2),
      [PROBE_TEST_PATH]: valueTest(2),
    });
    git(orphanRoot, ["add", "-A"]);
    git(orphanRoot, ["commit", "-m", "chore: seed the orphan fixture"]);
    git(orphanRoot, ["checkout", "--orphan", "orphan-lane"]);
    git(orphanRoot, ["rm", "-rf", "--cached", "."]);
    writeTree(orphanRoot, {
      "src/value.ts": valueFile(2),
      [PROBE_TEST_PATH]: valueTest(2),
    });
    git(orphanRoot, ["add", "-A"]);
    git(orphanRoot, ["commit", "-m", "feat: the orphan candidate"]);
    const orphan = await composeProbe(orphanRoot, orphanWorkspace, orphanHost, {});
    const candidateOnly = await orphan.run([
      "obligation",
      "run",
      REF,
      "--leg",
      "candidate",
      "--scope",
      "acceptance",
    ]);
    expect(candidateOnly.exitCode).toBe(0);
    const orphanStatus = await orphan.run(["workflow", "status", REF]);
    expect(orphanStatus.exitCode).toBe(0);
    expect(findFactMet(dataOf(orphanStatus), "criteriaProved")).toBe(false);
    const orphanText = fullText(orphanStatus).toLowerCase();
    expect(orphanText).toContain("proof-01");
    expect(orphanText).toMatch(/base|merge-base|unattempted|not attempted/u);
  }, 180_000);

  test("AC-08 acceptance phase order and coder path guard are enforced", async () => {
    const rootPackage = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8")) as {
      readonly scripts?: Record<string, string>;
    };
    expect(rootPackage.scripts?.typecheck ?? "").toContain(
      "pnpm exec tsc -p tests/acceptance/tsconfig.verification-evidence.json",
    );
    const acceptanceTsconfigPath = join(
      process.cwd(),
      "tests/acceptance/tsconfig.verification-evidence.json",
    );
    expect(existsSync(acceptanceTsconfigPath)).toBe(true);
    const acceptanceTsconfig = JSON.parse(readFileSync(acceptanceTsconfigPath, "utf8")) as {
      readonly extends?: string;
      readonly compilerOptions?: Record<string, unknown>;
      readonly include?: readonly string[];
    };
    expect(acceptanceTsconfig.extends).toBe("../../tsconfig.base.json");
    expect(acceptanceTsconfig.compilerOptions?.noEmit).toBe(true);
    expect(acceptanceTsconfig.include).toHaveLength(1);
    expect(acceptanceTsconfig.include?.[0] ?? "").toContain(
      "verification-evidence.acceptance.test.ts",
    );
    expect(existsSync(join(process.cwd(), ACCEPTANCE_PATH))).toBe(true);

    const badOrderContract = contractYaml({
      activeFlags: ["data", "security"],
      phases: [
        {
          id: "PH-01",
          title: "Deliver the coder phase first",
          goal: "the coder starts first",
          criteria: ["AC-01"],
          paths: ["src/value.ts"],
          steps: [{ id: "PH-01-S01", action: "Write code", verify: [{ cite: "gate" }] }],
          verify: [{ cite: "gate" }],
          dependsOn: [],
        },
        {
          id: "PH-02",
          title: "Write the late acceptance tests",
          goal: "the acceptance tests are late",
          criteria: ["AC-01"],
          paths: [ACCEPTANCE_PATH],
          steps: [{ id: "PH-02-S01", action: "Write acceptance test", verify: [{ cite: "gate" }] }],
          verify: [{ cite: "gate" }],
          dependsOn: ["PH-01"],
          executor: "acceptance-author",
        },
      ],
    });
    const badEvents = seededEvents(REF, ["data", "security"]);
    const badProbe = await buildProbe({
      contract: badOrderContract,
      events: badEvents,
      baseFiles: { [ACCEPTANCE_PATH]: "// the seeded acceptance test placeholder\n" },
    });
    const lint = await badProbe.run(["lint", "change", REF]);
    expect(lint.exitCode).not.toBe(0);
    const lintText = errorText(lint);
    expect(lintText).toMatch(/PH-0[12]/u);
    expect(lintText.toLowerCase()).toContain("acceptance");

    const plan = await badProbe.run(["plan", "validate", REF]);
    expect(plan.exitCode !== 0 || fullText(plan).includes("errors")).toBe(true);
    const planText = fullText(plan);
    expect(planText).toMatch(/PH-0[12]/u);
    expect(planText.toLowerCase()).toContain("acceptance");

    const preflight = await badProbe.run(["preflight", REF]);
    expect(preflight.exitCode).not.toBe(0);
    const preflightText = errorText(preflight);
    expect(preflightText).toMatch(/PH-0[12]/u);
    expect(preflightText.toLowerCase()).toContain("acceptance");

    const contractBeforeWrite = readFileSync(badProbe.contractFile, "utf8");
    const eventsBeforeWrite = readFileSync(badProbe.eventsFile, "utf8");
    const headBeforeWrite = HEAD(badProbe.root);
    const itemPath = writeScratchFile(
      badProbe,
      "late-criterion.yaml",
      '{item: {type: "example", statement: "a late criterion"}}\n',
    );
    const write = await badProbe.run([
      "contract",
      "add",
      REF,
      "--section",
      "criteria",
      "--from-file",
      itemPath,
      "--role",
      "contract-author",
    ]);
    expect(write.exitCode).not.toBe(0);
    expect(errorCode(errorRecordOf(write))).toBeDefined();
    const writeText = fullText(write);
    expect(writeText).toMatch(/PH-0[12]/u);
    expect(writeText.toLowerCase()).toContain("acceptance");
    expect(readFileSync(badProbe.contractFile, "utf8")).toBe(contractBeforeWrite);
    expect(readFileSync(badProbe.eventsFile, "utf8")).toBe(eventsBeforeWrite);
    expect(HEAD(badProbe.root)).toBe(headBeforeWrite);

    const goodOrderProbe = await buildProbe({
      contract: contractYaml({
        activeFlags: ["data", "security"],
        tests: [{ id: "TC-01", path: ACCEPTANCE_PATH, case: "the probe runs" }],
        phases: defaultPhases(true),
      }),
      events: seededEvents(REF, ["data", "security"]),
      baseFiles: { [ACCEPTANCE_PATH]: "// the seeded acceptance test placeholder\n" },
    });
    const planGood = await goodOrderProbe.run(["plan", "validate", REF]);
    expect(planGood.exitCode).toBe(0);
    expect(fullText(planGood).toLowerCase()).not.toContain("precede");

    // Coder commit touching a declared acceptance path is refused with zero
    // bytes committed; the acceptance author's write is admitted.
    const guardContract = contractYaml({
      activeFlags: ["data"],
      tests: [{ id: "TC-01", path: ACCEPTANCE_PATH, case: "the probe runs" }],
      phases: [
        {
          id: "PH-01",
          title: "Write the acceptance tests first",
          goal: "the acceptance tests exist first",
          criteria: ["AC-01"],
          paths: [ACCEPTANCE_PATH],
          steps: [
            { id: "PH-01-S01", action: "Write the acceptance test", verify: [{ cite: "gate" }] },
          ],
          verify: [{ cite: "gate" }],
          dependsOn: [],
          executor: "acceptance-author",
        },
        {
          id: "PH-02",
          title: "Deliver the probe",
          goal: "the probe lands",
          criteria: ["AC-01"],
          paths: ["src/value.ts"],
          steps: [{ id: "PH-02-S01", action: "Write code", verify: [{ cite: "gate" }] }],
          verify: [{ cite: "gate" }],
          dependsOn: ["PH-01"],
        },
      ],
    });
    const coderProbe = await buildProbe({
      contract: guardContract,
      events: seededEvents(REF, ["data"]),
      baseFiles: { [ACCEPTANCE_PATH]: "// the authored acceptance test\n" },
      environment: { [IDENTITY_VARIABLE]: "coder" },
      branchFiles: { [ACCEPTANCE_PATH]: "// the coder changed the acceptance test\n" },
    });
    writeFileSync(
      join(coderProbe.root, ACCEPTANCE_PATH),
      "// the coder tries to change the acceptance test\n",
      "utf8",
    );
    git(coderProbe.root, ["add", ACCEPTANCE_PATH]);
    const coderHead = HEAD(coderProbe.root);
    const coderCommit = await coderProbe.run(["commit", REF]);
    expect(coderCommit.exitCode).not.toBe(0);
    expect(errorText(coderCommit)).toContain(ACCEPTANCE_PATH);
    expect(errorText(coderCommit).toLowerCase()).toContain("coder");
    expect(HEAD(coderProbe.root)).toBe(coderHead);

    const authorProbe = await buildProbe({
      contract: guardContract,
      events: seededEvents(REF, ["data"]),
      baseFiles: { [ACCEPTANCE_PATH]: "// the authored acceptance test\n" },
      environment: { [IDENTITY_VARIABLE]: "acceptance-author" },
      branchFiles: { [ACCEPTANCE_PATH]: "// the acceptance author revised the test\n" },
    });
    writeFileSync(
      join(authorProbe.root, ACCEPTANCE_PATH),
      "// the acceptance author revises the acceptance test\n",
      "utf8",
    );
    git(authorProbe.root, ["add", ACCEPTANCE_PATH]);
    const authorHead = HEAD(authorProbe.root);
    const authorCommit = await authorProbe.run(["commit", REF]);
    expect(authorCommit.exitCode).toBe(0);
    expect(HEAD(authorProbe.root)).not.toBe(authorHead);
  }, 180_000);

  test("AC-09 obligation commands run only under the command policy", async () => {
    const observation = "observation.json";
    const script = [
      'import { writeFileSync } from "node:fs";',
      'import { join } from "node:path";',
      "const argv = process.argv.slice(2);",
      "const payload = {",
      "  cwd: process.cwd(),",
      "  argv,",
      "  hasSecret: Object.keys(process.env).some((key) => key.includes('PROBE_SECRET')),",
      "  secretValue: process.env.PROBE_SECRET_TOKEN ?? null,",
      "};",
      `writeFileSync(join(${JSON.stringify("OBS_PLACEHOLDER")}), JSON.stringify(payload));`,
      "",
    ].join("\n");
    const allowedProbe = await buildProbe({
      config: [
        "commandPolicy:",
        "  allow:",
        "    - [bun, run, scripts/probe.ts]",
        "surfaceMap:",
        "  schemaVersion: delivery.surface-map.v1",
        "  flags:",
        "    data:",
        "      - packages/core/src/state/**",
        "  protected:",
        "    - .jaiship/config.yaml",
        "  thinCoverageBelow: 0.6",
        "provider:",
        "  profiles:",
        "    profiles:",
        "      delivery:",
        "        tier: standard",
        "        providers: []",
        "        seats:",
        "          coder: {model: deepseek/deepseek-flash, pacingClass: judgment, capability: text-only}",
        "",
      ].join("\n"),
      contract: contractYaml({
        obligations: [
          commandObligation({
            argv: ["bun", "run", "scripts/probe.ts", "$(touch evil.txt)"],
            cwd: ".",
            origin: "tool",
          }),
        ],
        tests: [],
      }),
      environment: { PROBE_SECRET_TOKEN: "super-secret-acceptance-token" },
      branchFiles: {
        "scripts/probe.ts": script.replace("OBS_PLACEHOLDER", join(APPROVED_BASE, "placeholder")),
      },
    });
    // Rebuild the probe script with the concrete observation file path.
    const obsPath = join(allowedProbe.rootScope, observation);
    writeFileSync(
      join(allowedProbe.root, "scripts/probe.ts"),
      script.replace("OBS_PLACEHOLDER", obsPath),
      "utf8",
    );
    git(allowedProbe.root, ["add", "scripts/probe.ts"]);
    git(allowedProbe.root, ["commit", "-m", "chore: wire the probe observation path"]);

    const allowed = await allowedProbe.run([
      "obligation",
      "run",
      REF,
      "--leg",
      "candidate",
      "--id",
      "PROOF-01",
    ]);
    expect(allowed.exitCode).toBe(0);
    expect(existsSync(obsPath)).toBe(true);
    const observed = JSON.parse(readFileSync(obsPath, "utf8")) as {
      readonly cwd: string;
      readonly argv: readonly string[];
      readonly hasSecret: boolean;
      readonly secretValue: string | null;
    };
    expect(observed.argv).toContain("$(touch evil.txt)");
    expect(observed.hasSecret).toBe(false);
    expect(observed.secretValue).toBeNull();
    expect(observed.cwd.length).toBeGreaterThan(0);
    expect(observed.cwd).not.toBe(process.cwd());
    expect(existsSync(join(observed.cwd, "evil.txt"))).toBe(false);
    expect(existsSync(join(allowedProbe.root, "evil.txt"))).toBe(false);
    const payload = lastGateRun(allowedProbe);
    expect(evidenceTextOf(payload).length).toBeGreaterThan(2);
    const resultText = `${fullText(allowed)}\n${JSON.stringify(payload)}`.toLowerCase();
    expect(resultText).toContain("scripts/probe.ts");
    expect(resultText).toContain("origin");
    expect(resultText).toMatch(/bounded|truncated|stdout|output|result/u);

    const deniedProbe = await buildProbe({
      config: DEFAULT_CONFIG,
      contract: contractYaml({
        obligations: [
          commandObligation({
            argv: ["bun", "run", "scripts/not-allowed.ts"],
            cwd: ".",
            origin: "tool",
          }),
        ],
        tests: [],
      }),
      branchFiles: {
        "scripts/not-allowed.ts": 'console.log("should not run");\n',
      },
    });
    const denied = await deniedProbe.run([
      "obligation",
      "run",
      REF,
      "--leg",
      "candidate",
      "--id",
      "PROOF-01",
    ]);
    expect(denied.exitCode).not.toBe(0);
    expect(errorCode(errorRecordOf(denied))).toBe("change.command.not-allowed");
    const deniedText = errorText(denied);
    expect(deniedText).toContain("change.command.not-allowed");
    expect(deniedText.toLowerCase()).toMatch(/decision|policy/u);
    expect(gateRunPayloads(deniedProbe)).toHaveLength(0);
  }, 180_000);

  test("AC-10 evidence vault is host-level, survives worktree changes and enforces roles", async () => {
    const probe = await buildProbe({
      branchFiles: {
        "src/value.ts": valueFile(2),
        [PROBE_TEST_PATH]: valueTest(2),
      },
    });
    const body = "the evidence body from the acceptance suite\n";
    const bodyPath = writeScratchFile(probe, "body.txt", body);
    const put = await putEvidence(probe, bodyPath, {
      trust: "tool-observed",
      summary: "acceptance evidence body",
    });
    expect(put.exitCode).toBe(0);
    const vault = join(probe.stateRoot, "evidence");
    expect(existsSync(vault)).toBe(true);
    expect(probe.stateRoot.startsWith(probe.host.hostRoot)).toBe(true);
    expect(probe.root.startsWith(probe.stateRoot)).toBe(false);
    expect(walkFiles(vault).length).toBeGreaterThan(0);
    const refs = evidenceRefCandidates(put);
    expect(refs.length).toBeGreaterThan(0);
    const list = await listEvidence(probe);
    expect(list.exitCode).toBe(0);
    expect(fullText(list)).toContain(REF);
    const show = await showEvidence(probe, refs);
    expect(show.exitCode).toBe(0);
    const get = await getEvidence(probe, refs);
    expect(get.exitCode).toBe(0);
    expect(bodyReturned(get, body)).toBe(true);

    // Branch rename, rebase and deleted worktree keep the record by identity.
    git(probe.root, ["branch", "-m", BRANCH, `${BRANCH}-renamed`]);
    const afterRename = await getEvidence(probe, refs);
    expect(afterRename.exitCode).toBe(0);
    expect(bodyReturned(afterRename, body)).toBe(true);
    const worktreeRoot = addWorktree(probe.root, probe.rootScope, "evidence-lane");
    const worktreeProbe = await composeProbe(worktreeRoot, probe.rootScope, probe.host, {}, {});
    const inWorktree = await getEvidence(worktreeProbe, refs);
    expect(inWorktree.exitCode).toBe(0);
    expect(bodyReturned(inWorktree, body)).toBe(true);
    git(probe.root, ["worktree", "remove", "--force", worktreeRoot]);
    removeDirectory(worktreeRoot);
    const afterDelete = await getEvidence(probe, refs);
    expect(afterDelete.exitCode).toBe(0);
    expect(bodyReturned(afterDelete, body)).toBe(true);

    // put refuses a non-tool role; keep refuses coder but admits PM or CEO.
    const coderPut = await putEvidence(probe, bodyPath, { role: "coder" });
    expect(coderPut.exitCode).not.toBe(0);
    const coderKeep = await keepEvidence(probe, refs, "coder");
    expect(coderKeep.exitCode).not.toBe(0);
    let kept: Run | undefined;
    for (const role of ["pm", "ceo"]) {
      const attempt = await keepEvidence(probe, refs, role);
      if (attempt.exitCode === 0) {
        kept = attempt;
        break;
      }
    }
    expect(kept?.exitCode).toBe(0);

    // A missing body is reported absent, never green.
    removeEvidenceBodies(probe);
    const missingGet = await getEvidence(probe, refs);
    const missingShow = await showEvidence(probe, refs);
    const missingText = `${fullText(missingGet)}\n${fullText(missingShow)}`.toLowerCase();
    expect(missingGet.exitCode !== 0 || missingShow.exitCode !== 0).toBe(true);
    expect(missingText).toMatch(/absent|missing|not found|integrity|unavailable/u);
    expect(bodyReturned(missingGet, body)).toBe(false);
  }, 180_000);

  test("AC-11 retention, caps, keep pinning and no release surface", async () => {
    const probe = await buildProbe();
    const oversized = Buffer.alloc(BODY_MAX_BYTES + 1, 0x61);
    const oversizedPath = writeScratchFile(probe, "oversized.bin", oversized);
    const refusedSize = await putEvidence(probe, oversizedPath, { trust: "tool-observed" });
    expect(refusedSize.exitCode).not.toBe(0);
    const sizeText = errorText(refusedSize).toLowerCase();
    expect(sizeText).toContain("10485760");
    expect(sizeText).toMatch(/size|cap|limit/u);
    const vaultBefore = join(probe.stateRoot, "evidence");
    const bytesBefore = walkFiles(vaultBefore).reduce(
      (sum, relative) => sum + readFileSync(join(vaultBefore, relative)).length,
      0,
    );
    expect(bytesBefore).toBeLessThan(BODY_MAX_BYTES);

    // 20 bodies at the exact per-body cap fill the 200 MB change cap; the next
    // byte is refused with the existing bodies intact.
    const maxBody = Buffer.alloc(BODY_MAX_BYTES, 0x62);
    const maxPath = writeScratchFile(probe, "max.bin", maxBody);
    const filledRefs: string[] = [];
    let firstBodyText = "";
    for (let index = 0; index < 20; index += 1) {
      maxBody[0] = 0x61 + (index % 26);
      writeFileSync(maxPath, maxBody);
      const put = await putEvidence(probe, maxPath, {
        trust: "tool-observed",
        summary: `cap body ${String(index + 1)}`,
      });
      expect(put.exitCode).toBe(0);
      if (index === 0) firstBodyText = readFileSync(maxPath, "utf8");
      const candidates = evidenceRefCandidates(put);
      if (candidates[0] !== undefined) filledRefs.push(candidates[0]);
    }
    const oneByte = writeScratchFile(probe, "one-byte.bin", Buffer.from("x", "utf8"));
    const refusedTotal = await putEvidence(probe, oneByte, { trust: "tool-observed" });
    expect(refusedTotal.exitCode).not.toBe(0);
    const totalText = errorText(refusedTotal).toLowerCase();
    expect(totalText).toContain("209715200");
    expect(totalText).toMatch(/total|change|cap|size/u);
    const firstRef = filledRefs[0];
    expect(firstRef).toBeDefined();
    if (firstRef !== undefined) {
      const intact = await getEvidence(probe, [firstRef]);
      expect(intact.exitCode).toBe(0);
      expect(bodyReturned(intact, firstBodyText)).toBe(true);
    }

    // 90 days after closeout an unkept body is absent; keep pins one past TTL.
    const ttlProbe = await buildProbe({ clockNowMs: Date.parse("2026-12-15T10:00:00.000Z") });
    const ttlBody = "the unpinned body that expires";
    const keptBody = "the pinned body that outlives closeout";
    const ttlPath = writeScratchFile(ttlProbe, "ttl.txt", ttlBody);
    const ttlPut = await putEvidence(ttlProbe, ttlPath, { trust: "tool-observed" });
    expect(ttlPut.exitCode).toBe(0);
    const ttlRefs = evidenceRefCandidates(ttlPut);
    expect(ttlRefs.length).toBeGreaterThan(0);
    const keptPath = writeScratchFile(ttlProbe, "kept.txt", keptBody);
    const keptPut = await putEvidence(ttlProbe, keptPath, { trust: "tool-observed" });
    expect(keptPut.exitCode).toBe(0);
    const keptRefs = evidenceRefCandidates(keptPut);
    expect(keptRefs.length).toBeGreaterThan(0);
    const beforeClose = await getEvidence(ttlProbe, ttlRefs);
    expect(bodyReturned(beforeClose, ttlBody)).toBe(true);

    const existing = readRawEvents(ttlProbe.eventsFile);
    const lastSequence = existing.reduce((max, event) => {
      const sequence = typeof event.sequence === "number" ? event.sequence : 0;
      return Math.max(max, sequence);
    }, 0);
    const closedLine = seedEvent(
      REF,
      lastSequence + 1,
      "capsule.closed",
      "closeout",
      {
        decisionCounts: {},
        eventCount: existing.length,
        digest: "0".repeat(64),
      },
      SEED_TIME,
    );
    writeFileSync(
      ttlProbe.eventsFile,
      `${readFileSync(ttlProbe.eventsFile, "utf8")}${closedLine}`,
      "utf8",
    );
    let pinned: Run | undefined;
    for (const role of ["pm", "ceo"]) {
      const attempt = await keepEvidence(ttlProbe, keptRefs, role);
      if (attempt.exitCode === 0) {
        pinned = attempt;
        break;
      }
    }
    expect(pinned?.exitCode).toBe(0);

    ttlProbe.setClock(Date.parse("2027-03-20T10:00:00.000Z"));
    const expiredGet = await getEvidence(ttlProbe, ttlRefs);
    const expiredShow = await showEvidence(ttlProbe, ttlRefs);
    expect(bodyReturned(expiredGet, ttlBody)).toBe(false);
    expect(`${fullText(expiredGet)}\n${fullText(expiredShow)}`.toLowerCase()).toMatch(
      /absent|missing|expired|unavailable/u,
    );
    const keptGet = await getEvidence(ttlProbe, keptRefs);
    expect(bodyReturned(keptGet, keptBody)).toBe(true);
    const release = await ttlProbe.run([
      "evidence",
      "release",
      REF,
      keptRefs[0] ?? "ref",
      "--role",
      "pm",
    ]);
    expect(release.exitCode).not.toBe(0);
    const keepExpires = await ttlProbe.run([
      "evidence",
      "keep",
      REF,
      keptRefs[0] ?? "ref",
      "--role",
      "pm",
      "--expires",
      "2027-01-01",
    ]);
    expect(keepExpires.exitCode).not.toBe(0);
  }, 240_000);

  test("AC-12 provenance, trust levels, integrity and capsule audit facts", async () => {
    const probe = await buildProbe({
      branchFiles: {
        "src/value.ts": valueFile(2),
        [PROBE_TEST_PATH]: valueTest(2),
      },
    });
    const body = "the provenance body";
    const bodyPath = writeScratchFile(probe, "provenance.txt", body);
    const put = await putEvidence(probe, bodyPath, {
      trust: "claimed",
      summary: "claimed provenance body",
    });
    expect(put.exitCode).toBe(0);
    const refs = evidenceRefCandidates(put);
    expect(refs.length).toBeGreaterThan(0);
    const show = await showEvidence(probe, refs);
    expect(show.exitCode).toBe(0);
    const showData = dataOf(show);
    const showText = JSON.stringify(showData);
    const head = HEAD(probe.root);
    expect(showText).toContain(head);
    expect(allStrings(showData).some((item) => item === "claimed")).toBe(true);
    expect(allStrings(showData).some((item) => item === "tool-observed")).toBe(false);
    const trustValues = valuesForKeys(showData, ["trust"]);
    const trustText = JSON.stringify(trustValues);
    if (trustText.includes("claimed")) expect(trustText).not.toContain("independently-verified");
    expect(showText.toLowerCase()).toContain("producer");
    expect(showText.toLowerCase()).toMatch(/command/u);
    expect(showText.toLowerCase()).toMatch(/version/u);
    expect(showText.toLowerCase()).toMatch(/environment|fingerprint/u);
    expect(showText.toLowerCase()).toContain("tree");
    expect(showText.toLowerCase()).toContain("role");
    const get = await getEvidence(probe, refs);
    expect(bodyReturned(get, body)).toBe(true);
    const afterGet = await showEvidence(probe, refs);
    expect(allStrings(dataOf(afterGet)).some((item) => item === "claimed")).toBe(true);

    // Tampering the stored body fails the content hash as an integrity failure.
    const vault = join(probe.stateRoot, "evidence");
    const bodyFile = walkFiles(vault)
      .map((relative) => join(vault, relative))
      .find((file) => {
        try {
          const content = readFileSync(file, "utf8");
          return content === body || content.includes(body);
        } catch {
          return false;
        }
      });
    expect(bodyFile).toBeDefined();
    if (bodyFile !== undefined) writeFileSync(bodyFile, "tampered body", "utf8");
    const tampered = await getEvidence(probe, refs);
    const tamperedText =
      `${fullText(tampered)}\n${JSON.stringify(tampered.envelope ?? {})}`.toLowerCase();
    expect(tampered.exitCode !== 0 || tamperedText.includes("integrity")).toBe(true);
    expect(tamperedText).toMatch(/integrity|hash|mismatch|corrupt|absent/u);
    expect(bodyReturned(tampered, "tampered body")).toBe(false);

    // Audit facts stay in the capsule gate.run events.
    const run = await probe.run([
      "obligation",
      "run",
      REF,
      "--leg",
      "candidate",
      "--scope",
      "acceptance",
    ]);
    expect(run.exitCode).toBe(0);
    const payload = lastGateRun(probe);
    expect(payload.subject).toBeDefined();
    expect(payload.leg).toBe("candidate");
    expect(String(payload.tree ?? "").length).toBeGreaterThan(0);
    expect(payload.command).toBeDefined();
    expect(payload.status).toBeDefined();
    expect(payload.counts).toBeDefined();
    expect(payload.durationMs).toBeDefined();
    expect(payload.environment).toBeDefined();
    expect(payload.evidence).toBeDefined();
    const parsed = deliveryCore.parseCapsuleEvents(readFileSync(probe.eventsFile, "utf8"));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      const event = parsed.events.find(
        (item: CapsuleEvent) => String(item.kind as string) === "gate.run",
      );
      expect(event).toBeDefined();
      expect(event?.writer).toBe("verify");
    }
  }, 180_000);

  test("AC-13 quality gates refuse green without executed test-execution evidence", async () => {
    const spawnReturning = (
      options: {
        readonly gateStdout?: string;
        readonly gateStatus?: number;
        readonly testStdout?: string;
        readonly testStatus?: number;
      } = {},
    ): { readonly runner: HarnessSpawnRunner; readonly calls: () => readonly string[] } => {
      const calls: string[] = [];
      const gateStdout = options.gateStdout ?? "2 pass\n0 fail\n\nRan 2 tests across 1 file.\n";
      const gateStatus = options.gateStatus ?? 0;
      const testStdout = options.testStdout ?? "2 pass\n0 fail\n\nRan 2 tests across 1 file.\n";
      const testStatus = options.testStatus ?? 0;
      const runner: HarnessSpawnRunner = async (file, args): Promise<HarnessSpawnRunnerResult> => {
        calls.push(`${file} ${args.join(" ")}`);
        if (file === "bun" && args[0] === "run" && args[1] === "check") {
          return { stdout: gateStdout, stderr: "", status: gateStatus, timedOut: false };
        }
        if (file === "bun" && args[0] === "test") {
          return { stdout: testStdout, stderr: "", status: testStatus, timedOut: false };
        }
        return { stdout: gateStdout, stderr: "", status: gateStatus, timedOut: false };
      };
      return { runner, calls: () => calls };
    };
    const preparePassingCandidate = async (
      stdout: string,
    ): Promise<{ readonly probe: Probe; readonly calls: () => readonly string[] }> => {
      const spawn = spawnReturning({ gateStdout: stdout, gateStatus: 0 });
      const probe = await buildProbe({
        harnessSpawnRunner: spawn.runner,
        branchFiles: {
          "src/value.ts": valueFile(2),
          [PROBE_TEST_PATH]: valueTest(2),
        },
      });
      const obligationRun = await probe.run([
        "obligation",
        "run",
        REF,
        "--leg",
        "candidate",
        "--scope",
        "acceptance",
      ]);
      expect(obligationRun.exitCode).toBe(0);
      expect(statusOf(lastGateRun(probe))).toBe("PASS");
      return { probe, calls: spawn.calls };
    };
    const isGreenOutcome = (run: Run): boolean => {
      if (run.exitCode !== 0) return false;
      const data = dataOf(run);
      const gates = Array.isArray(data.gates) ? data.gates : [];
      const hasFail = gates.some(
        (gate) => isRecord(gate) && String(gate.verdict).toLowerCase() !== "pass",
      );
      if (hasFail) return false;
      const text = fullText(run).toLowerCase();
      return !/"verdict"\s*:\s*"(fail|red|blocked)"/u.test(text);
    };

    const valid = await preparePassingCandidate("2 pass\n0 fail\n\nRan 2 tests across 1 file.\n");
    const greenRun = await valid.probe.run(["verify", "gates", REF, "--quality-gates"]);
    expect(valid.calls().some((call) => call.includes("run check"))).toBe(true);
    expect(isGreenOutcome(greenRun)).toBe(true);
    expect(fullText(greenRun).toLowerCase()).toContain("evidence");

    const zero = await preparePassingCandidate("0 pass\n0 fail\n\nRan 0 tests across 1 file.\n");
    const zeroRun = await zero.probe.run(["verify", "gates", REF, "--quality-gates"]);
    expect(isGreenOutcome(zeroRun)).toBe(false);
    const zeroText = fullText(zeroRun).toLowerCase();
    expect(zeroText).toMatch(/zero|executed|not run/u);
    expect(zeroText).toContain("evidence");
    const zeroPayloads = readRawEvents(zero.probe.eventsFile)
      .filter((event) => event.kind === "gate.outcome")
      .map((event) => event.payload);
    expect(JSON.stringify(zeroPayloads).toLowerCase()).toMatch(/fail|zero|evidence/u);

    const partial = await preparePassingCandidate(
      "4 pass\n1 skip\n0 fail\n\nRan 5 tests across 1 file.\n",
    );
    const partialRun = await partial.probe.run(["verify", "gates", REF, "--quality-gates"]);
    expect(isGreenOutcome(partialRun)).toBe(false);
    const partialText = fullText(partialRun).toLowerCase();
    expect(partialText).toMatch(/selected|executed|skip/u);
    expect(partialText).toContain("evidence");

    const missingBody = await preparePassingCandidate(
      "2 pass\n0 fail\n\nRan 2 tests across 1 file.\n",
    );
    const missingVault = join(missingBody.probe.stateRoot, "evidence");
    rmSync(missingVault, { recursive: true, force: true });
    const missingRun = await missingBody.probe.run(["verify", "gates", REF, "--quality-gates"]);
    expect(isGreenOutcome(missingRun)).toBe(false);
    const missingText = fullText(missingRun).toLowerCase();
    expect(missingText).toMatch(/missing|absent|body|evidence/u);
    expect(missingText).toContain("proof-01");

    const staleBody = await preparePassingCandidate(
      "2 pass\n0 fail\n\nRan 2 tests across 1 file.\n",
    );
    git(staleBody.probe.root, [
      "commit",
      "--allow-empty",
      "-m",
      "feat: move after quality evidence",
    ]);
    const staleRun = await staleBody.probe.run(["verify", "gates", REF, "--quality-gates"]);
    expect(isGreenOutcome(staleRun)).toBe(false);
    const staleText = fullText(staleRun).toLowerCase();
    expect(staleText).toMatch(/stale|evidence/u);
    expect(staleText).toContain("proof-01");

    const failing = await buildProbe({
      harnessSpawnRunner: spawnReturning({
        gateStdout: "2 pass\n0 fail\n\nRan 2 tests across 1 file.\n",
        gateStatus: 0,
        testStdout: "1 pass\n1 fail\n\nRan 2 tests across 1 file.\n",
        testStatus: 1,
      }).runner,
      branchFiles: {
        "src/value.ts": valueFile(2),
        [PROBE_TEST_PATH]: valueTest(3),
      },
    });
    const failingObligation = await failing.run([
      "obligation",
      "run",
      REF,
      "--leg",
      "candidate",
      "--scope",
      "acceptance",
    ]);
    expect(failingObligation.exitCode).toBe(0);
    expect(statusOf(lastGateRun(failing))).toBe("FAIL");
    const failingRun = await failing.run(["verify", "gates", REF, "--quality-gates"]);
    expect(isGreenOutcome(failingRun)).toBe(false);
    const failingText = fullText(failingRun).toLowerCase();
    expect(failingText).toContain("proof-01");
    expect(failingText).toContain("evidence");
  }, 240_000);
});
