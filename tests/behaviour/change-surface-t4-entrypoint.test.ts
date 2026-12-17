/**
 * TC-30 (GH-437 AC-06, AC-14; PROOF-30) — the new surface answers through the
 * shipped entrypoint over the production composition in a scratch repository.
 *
 * The arms drive `runEntrypoint` over `createProductionComposer` with no handler
 * call of their own: `contract classify` proposes and writes nothing, `lint
 * change` reads the surface map at the merge base and raises
 * `change.map.protected` on a protected touch, and `obligation mutate` refuses a
 * non-reviewer role and records one host-local result for the reviewer. Two arms
 * prove the shipped composition's own wiring: `review finding add` records the
 * process finding on an unflagged mapped surface, and the shipped ticket read
 * carries the ticket (a card that leaves a check uncovered refuses) while a
 * non-ticket section fetch opens no tracker read. One arm overrides the delivered
 * `context` definition to prove the pure bundle's refusal without composition.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  emitContractDocument,
  parseProjectIdentityMarker,
  projectStateRoot,
} from "@delivery-os/core";
import type { BrandIdentity, CapsuleEvent, ContractDocument } from "@delivery-os/core/contracts";
import { parseDocument } from "yaml";
import { createContextCommandDefinition } from "../../packages/cli/src/commands/context";
import { runEntrypoint } from "../../packages/cli/src/entrypoint";
import type { CommandProgram } from "../../packages/cli/src/index";
import {
  createProductionComposer,
  type ProductionCompositionFacts,
} from "../../packages/cli/src/production";
import { parseContractDocument } from "../../packages/core/src/domain/contract-document";
import { createRepository, git } from "../fixtures/projects/temp-repos";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";

const REF = "GH-901";
const FOLDER = "doc/changes/2026-12/2026-12-08--GH-901--t4-entrypoint-probe";

const CONFIG = [
  "commandPolicy:",
  "  allow:",
  "    - [bun, test]",
  "    - [git, diff]",
  "surfaceMap:",
  "  schemaVersion: delivery.surface-map.v1",
  "  flags:",
  "    data:",
  "      - packages/core/src/state/**",
  "    contract:",
  "      - packages/core/src/contracts/**",
  "  protected:",
  "    - .jaiship/config.yaml",
  "  thinCoverageBelow: 0.6",
  "provider:",
  "  profiles:",
  "    profiles:",
  "      delivery:",
  "        seats:",
  "          coder: {model: deepseek/deepseek-flash, pacingClass: judgment, capability: text-only}",
  "",
].join("\n");

const CI = [
  "jobs:",
  "  check:",
  "    name: pnpm check",
  "    runs-on: ubuntu-latest",
  "    steps:",
  "      - run: git diff --check",
  "      - run: pnpm check",
  "",
].join("\n");

const VALUE = "export const value = () => {\n  return 1;\n};\n";
const VALUE_TEST = [
  'import { expect, test } from "bun:test";',
  'import { value } from "./value";',
  'test("value", () => { expect(value()).toBe(2); });',
  "",
].join("\n");

const FAULT_SET = [
  "name: default",
  "mutations:",
  "  - path: src/value.ts",
  '    find: "return 1"',
  '    replace: "return 2"',
  "",
].join("\n");

/** One light card whose declared write paths are the two paths the branch touches. */
const CONTRACT = [
  'schemaVersion: "change.contract.v1"',
  `changeRef: "${REF}"`,
  "revision: 1",
  'generatedBy: "contract set@0.1.0"',
  'title: "the entrypoint surface probe"',
  'kind: "feature"',
  "goal:",
  '  statement: "the probe runs"',
  "  docs: none",
  "  scope:",
  '    in: ["the probe"]',
  "  nonGoals: []",
  "criteria:",
  '  - {id: "AC-01", type: "example", statement: "the probe runs"}',
  "facts: []",
  "decisions: { taken: [], openQuestions: [] }",
  "proofs:",
  "  obligations:",
  '    - {id: "PROOF-01", criterion: "AC-01", establishes: "the probe runs",',
  '       observable: "the mutation result", predicate: "the command runs in the copy",',
  '       method: command, command: {cite: gate}, notProven: "an unrun proof",',
  "       expectedOnBase: red, requiredForMerge: true}",
  "  tests: []",
  "work:",
  "  commands:",
  "    - name: gate",
  '      spec: {argv: ["bun", "test", "src/value.test.ts"], cwd: ".", origin: tool}',
  "  phases:",
  '    - id: "PH-01"',
  '      title: "Deliver the probe"',
  '      goal: "the probe lands"',
  '      criteria: ["AC-01"]',
  "      paths:",
  '        - ".jaiship/config.yaml"',
  '        - "src/value.ts"',
  "      steps:",
  '        - {id: "PH-01-S01", action: "Write the probe", verify: [{cite: gate}]}',
  "      verify: [{cite: gate}]",
  "      dependsOn: []",
  "      handover: {required: false, nextInputs: []}",
  "flags: {active: [], removed: [], risks: []}",
  "",
].join("\n");

const PM_NOTES = [
  `change_id: ${REF}`,
  'title: "the entrypoint surface probe"',
  "notes:",
  '  - text: "the probe is seeded"',
  "    type: info",
  '    date: "2026-12-08"',
  "",
].join("\n");

const SEED_TIME = "2026-12-08T10:00:00.000Z";

const seedLine = (
  sequence: number,
  kind: CapsuleEvent["kind"],
  writer: string,
  payload: Readonly<Record<string, unknown>>,
): string =>
  `${JSON.stringify({
    schemaId: "delivery.capsule.event.v3",
    sequence,
    eventKey: `seed-${sequence}`,
    workItemRef: REF,
    runId: "seed",
    kind,
    writer,
    occurredAt: SEED_TIME,
    payload,
  })}\n`;

const EVENTS =
  seedLine(1, "capsule.opened", "contract", {
    contractVersion: "delivery.capsule.v1",
    workItemRef: REF,
  }) +
  seedLine(2, "phase.transition", "phase", {
    phaseId: "intake",
    operation: "complete",
    outcome: "landed",
  });

const contractPort = {
  parse: (text: string) => {
    const document = parseDocument(text, { schema: "core", uniqueKeys: true, prettyErrors: false });
    if (document.errors.length > 0) return { ok: false as const, reason: "parse" as const };
    return { ok: true as const, value: document.toJS() };
  },
};

const documentOf = (text: string): ContractDocument => {
  const parsed = parseContractDocument(text, contractPort, { milestone: { required: false } });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.failures));
  return parsed.document;
};

type Probe = {
  readonly root: string;
  readonly program: CommandProgram;
  readonly brand: BrandIdentity;
};

let root: string | undefined;
const SAVED = {
  GIT_CONFIG_GLOBAL: process.env.GIT_CONFIG_GLOBAL,
  GIT_CONFIG_SYSTEM: process.env.GIT_CONFIG_SYSTEM,
  GIT_AUTHOR_NAME: process.env.GIT_AUTHOR_NAME,
  GIT_AUTHOR_EMAIL: process.env.GIT_AUTHOR_EMAIL,
  GIT_COMMITTER_NAME: process.env.GIT_COMMITTER_NAME,
  GIT_COMMITTER_EMAIL: process.env.GIT_COMMITTER_EMAIL,
};

afterEach(() => {
  if (root !== undefined) rmSync(root, { recursive: true, force: true });
  root = undefined;
  for (const [key, value] of Object.entries(SAVED)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const buildProbe = async (overrides: Partial<ProductionCompositionFacts> = {}): Promise<Probe> => {
  process.env.GIT_CONFIG_GLOBAL = "/dev/null";
  process.env.GIT_CONFIG_SYSTEM = "/dev/null";
  process.env.GIT_AUTHOR_NAME = "GH-437 fixture";
  process.env.GIT_AUTHOR_EMAIL = "fixture@example.invalid";
  process.env.GIT_COMMITTER_NAME = "GH-437 fixture";
  process.env.GIT_COMMITTER_EMAIL = "fixture@example.invalid";
  mkdirSync(join(process.cwd(), "tmp", "tmpdir"), { recursive: true });
  const base = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh437-t4-entrypoint-"));
  const repo = createRepository(base, "checkout");
  git(repo, ["branch", "-m", "main-tools"]);
  mkdirSync(join(repo, ".jaiship", "mutation"), { recursive: true });
  writeFileSync(join(repo, ".jaiship", "config.yaml"), CONFIG, "utf8");
  writeFileSync(join(repo, ".jaiship", "mutation", "default.yaml"), FAULT_SET, "utf8");
  mkdirSync(join(repo, ".github", "workflows"), { recursive: true });
  writeFileSync(join(repo, ".github", "workflows", "ci.yml"), CI, "utf8");
  mkdirSync(join(repo, "src"), { recursive: true });
  writeFileSync(join(repo, "src", "value.ts"), VALUE, "utf8");
  writeFileSync(join(repo, "src", "value.test.ts"), VALUE_TEST, "utf8");
  mkdirSync(join(repo, "doc", "planning", "concepts"), { recursive: true });
  copyFileSync(
    join(process.cwd(), "doc/planning/concepts/id-prefix-register.yaml"),
    join(repo, "doc", "planning", "concepts", "id-prefix-register.yaml"),
  );
  const canonical = emitContractDocument(documentOf(CONTRACT));
  mkdirSync(join(repo, FOLDER), { recursive: true });
  writeFileSync(join(repo, FOLDER, `chg-${REF}-contract.yaml`), canonical, "utf8");
  writeFileSync(join(repo, FOLDER, `chg-${REF}-pm-notes.yaml`), PM_NOTES, "utf8");
  writeFileSync(join(repo, FOLDER, "events.jsonl"), EVENTS, "utf8");
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", "chore: seed the production inputs"]);
  // The change branch touches both declared write paths, so the map rules read a
  // real merge-base diff and the protected touch is real.
  git(repo, ["checkout", "-b", "feat/GH-437/t4-entrypoint"]);
  writeFileSync(
    join(repo, ".jaiship", "config.yaml"),
    `${CONFIG}# the change touches the map\n`,
    "utf8",
  );
  writeFileSync(join(repo, "src", "value.ts"), `${VALUE}// the change touches the probe\n`, "utf8");
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", "feat: touch the protected surface"]);

  const home = join(base, "home");
  mkdirSync(home, { recursive: true });
  const brand = SYNTHETIC_BRAND;
  const program = await createProductionComposer({
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    harnessSpawnRunner: async (_file, _args, options) => {
      const text = readFileSync(join(options.cwd, "src", "value.ts"), "utf8");
      expect(text).toContain("return 2");
      return { stdout: "mutation observed", stderr: "", status: 1, timedOut: false };
    },
    environment: {
      HOME: home,
      PATH: "/usr/bin:/bin",
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_SYSTEM: "/dev/null",
    },
    cwd: repo,
    homeDirectory: home,
    workingName: brand.binaryName,
    processId: 4242,
    signalHost: { once: () => undefined, removeListener: () => undefined },
    ...overrides,
  })(brand, { command: "contract", groupScoped: false });
  const marker = parseProjectIdentityMarker(
    readFileSync(join(repo, ".git", "project-identity.json"), "utf8"),
  );
  if (marker === undefined) throw new Error("the project identity marker did not parse");
  mkdirSync(projectStateRoot(join(home, brand.stateDirectoryName), marker.cloneKey), {
    recursive: true,
  });
  root = repo;
  return { root: repo, program: program as CommandProgram, brand };
};

type Run = {
  readonly exitCode: number;
  readonly envelope?: Record<string, unknown>;
  readonly stderr: string;
};

const run = async (
  probe: Probe,
  argv: readonly string[],
  composeProgram?: (brand: BrandIdentity) => Promise<CommandProgram>,
): Promise<Run> => {
  const stdout = bufferSink();
  const stderr = bufferSink();
  const exitCode = await runEntrypoint(["--json", ...argv], {
    streams: { stdout, stderr },
    environment: {},
    declaredWorkingName: probe.brand.binaryName,
    composeProgram: composeProgram ?? (async () => probe.program),
    clock: { now: () => 1 },
    newRunId: () => "run-t4-entrypoint",
  });
  const text = stdout.value.trim();
  const envelope = text.length === 0 ? undefined : (JSON.parse(text) as Record<string, unknown>);
  return { exitCode, ...(envelope === undefined ? {} : { envelope }), stderr: stderr.value };
};

const dataOf = (outcome: Run): Record<string, unknown> =>
  (outcome.envelope?.data ?? {}) as Record<string, unknown>;

const errorOf = (outcome: Run): Record<string, unknown> =>
  (outcome.envelope?.error ?? {}) as Record<string, unknown>;

const gitStatus = (repo: string): string => git(repo, ["status", "--porcelain"]);

type ProviderReply = { readonly status: number; readonly body: unknown };

/**
 * A recording provider transport: the shipped ticket read runs unchanged over
 * synthetic provider bytes, so the probe needs no credential and no network.
 */
const ticketTransport = (
  calls: string[],
  block: () => string,
): { readonly send: (request: { readonly url: string }) => Promise<ProviderReply> } => ({
  send: async (request) => {
    calls.push(request.url);
    if (request.url.includes("/issues/901/comments?")) {
      return { status: 200, body: [{ id: 1, body: block(), user: { login: "probe" } }] };
    }
    if (request.url.includes("/issues/901/dependencies/")) {
      return { status: 200, body: [] };
    }
    if (/\/issues\/901$/u.test(request.url)) {
      return {
        status: 200,
        body: {
          number: 901,
          title: `${REF}: the probe`,
          state: "open",
          labels: [],
          updated_at: "2026-12-08T10:00:00Z",
        },
      };
    }
    return { status: 404, body: {} };
  },
});

const typedBlock = (...statements: readonly string[]): string =>
  [
    "```typed-block",
    ...statements.flatMap((statement, index) => [
      `- id: CHK-0${String(index + 1)}`,
      `  statement: ${statement}`,
    ]),
    "```",
  ].join("\n");

const syntheticCredentials = {
  resolve: () => ({ ok: true as const, material: { value: "synthetic-ticket-read" } }),
};

describe("TC-30 the new surface answers through the shipped entrypoint", () => {
  test("contract classify proposes and writes no byte, and lint change reads the merge-base map", async () => {
    const probe = await buildProbe();
    const eventsFile = join(probe.root, FOLDER, "events.jsonl");
    const eventsBefore = readFileSync(eventsFile, "utf8");
    const statusBefore = gitStatus(probe.root);

    const classify = await run(probe, [
      "contract",
      "classify",
      REF,
      "--paths",
      "packages/core/src/state/projection.ts",
    ]);
    expect({ exit: classify.exitCode, stderr: classify.stderr }).toEqual({ exit: 0, stderr: "" });
    const proposed = dataOf(classify);
    expect(proposed.arm).toBe("contract-propose");
    expect(
      (proposed.proposals as readonly { flag: string }[]).map((entry) => entry.flag),
    ).toContain("data");
    // A proposal writes nothing: no capsule byte, no commit, no dirty path.
    expect(readFileSync(eventsFile, "utf8")).toBe(eventsBefore);
    expect(gitStatus(probe.root)).toBe(statusBefore);

    const lint = await run(probe, ["lint", "change", REF]);
    expect(lint.exitCode).not.toBe(0);
    const error = errorOf(lint);
    expect(error.code).toBe("change.map.protected");
    const detail = lint.envelope?.detail as { report?: Record<string, unknown> } | undefined;
    const report = detail?.report;
    expect(report?.map).toMatchObject({ status: "read" });
    const findings = (report?.findings ?? []) as readonly { code: string }[];
    expect(findings.map((finding) => finding.code)).toContain("change.map.protected");
  }, 180_000);

  test("obligation mutate refuses a non-reviewer role and records one result for the reviewer", async () => {
    const probe = await buildProbe();

    const refused = await run(probe, [
      "obligation",
      "mutate",
      REF,
      "--id",
      "PROOF-01",
      "--role",
      "pm",
    ]);
    expect(refused.exitCode).not.toBe(0);
    expect(errorOf(refused).code).toBe("change.command.not-allowed");

    const statusBefore = gitStatus(probe.root);
    const mutated = await run(probe, [
      "obligation",
      "mutate",
      REF,
      "--id",
      "PROOF-01",
      "--role",
      "reviewer",
    ]);
    expect({ exit: mutated.exitCode, stderr: mutated.stderr }).toEqual({ exit: 0, stderr: "" });
    const data = dataOf(mutated);
    expect(data.arm).toBe("obligation-mutate");
    expect(data.obligationId).toBe("PROOF-01");
    const resultPath = String(data.resultPath);
    const lines = readFileSync(resultPath, "utf8").trim().split("\n");
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? "{}")).toMatchObject({
      obligationId: "PROOF-01",
      changeRef: REF,
    });
    // The source tree and the contract stay unchanged; the capsule accepts the
    // audited gate.run event append in the change's tracked events.jsonl (AC-06).
    expect(statusBefore).toBe("");
    expect(gitStatus(probe.root).trim()).toBe(`M ${FOLDER}/events.jsonl`);
  }, 180_000);

  test("a light change's coder bundle refuses an uncovered card and exits non-zero", async () => {
    const probe = await buildProbe();
    const covered = "the probe runs";
    const uncovered = { id: "CHK-02", statement: "the import takes the same flag" };
    const definition = createContextCommandDefinition({
      read: (ref) => ({
        ok: true,
        ref,
        folder: join(probe.root, FOLDER),
        file: join(probe.root, FOLDER, `chg-${REF}-contract.yaml`),
        text: emitContractDocument(documentOf(CONTRACT)),
        document: documentOf(CONTRACT),
      }),
      // A deterministic tracker read, injected so the probe needs no
      // credential or network call.
      ticket: () => ({
        title: `${REF}: the probe`,
        body: "A script parses progress lines.",
        checks: [{ id: "CHK-01", statement: covered }, uncovered],
      }),
      state: () => "delivery",
      nowIso: () => SEED_TIME,
    });

    const outcome = await run(
      probe,
      ["context", "bundle", REF, "--for", "coder", "--phase", "PH-01"],
      async () => ({ commands: { ...probe.program.commands, context: definition } }),
    );
    expect(outcome.exitCode).not.toBe(0);
    const bundle = dataOf(outcome).bundle as
      | {
          header?: { shape?: string };
          refusal?: { code?: string; check?: string };
        }
      | undefined;
    expect(bundle?.header?.shape).toBe("light");
    expect(bundle?.refusal?.code).toBe("change.coverage.missing");
    expect(bundle?.refusal?.check).toBe(uncovered.id);
  }, 180_000);

  test("the shipped composition reads the ticket and a goal fetch opens no tracker read", async () => {
    const calls: string[] = [];
    let block = typedBlock("the probe runs", "the import takes the same flag");
    const probe = await buildProbe({
      githubTransport: ticketTransport(calls, () => block),
      credentials: syntheticCredentials,
      repositoryFacts: { originUrl: "https://github.com/jaiship/probe.git" },
    });

    // The shipped `readContextTicket` carries the typed block; a card that
    // leaves CHK-02 without an obligation refuses the light coder bundle.
    const refused = await run(probe, [
      "context",
      "bundle",
      REF,
      "--for",
      "coder",
      "--phase",
      "PH-01",
    ]);
    expect(refused.exitCode).not.toBe(0);
    const refusedBundle = dataOf(refused).bundle as
      | { header?: { shape?: string }; refusal?: { code?: string; check?: string } }
      | undefined;
    expect(refusedBundle?.header?.shape).toBe("light");
    expect(refusedBundle?.refusal?.code).toBe("change.coverage.missing");
    expect(refusedBundle?.refusal?.check).toBe("CHK-02");
    expect(calls.some((url) => url.includes("/issues/901"))).toBe(true);

    // A covering card serves the bundle with the ticket among its sections.
    block = typedBlock("the probe runs");
    const served = await run(probe, [
      "context",
      "bundle",
      REF,
      "--for",
      "coder",
      "--phase",
      "PH-01",
    ]);
    expect(served.exitCode).toBe(0);
    // A served read writes no failure to stderr; the one line is the declared
    // offline state fallback (GH-489 API-6), disclosed once per invocation
    // because the read-telemetry effect enqueues through the state store.
    expect(served.stderr).toBe(
      "no resident state service is live: using the offline O(1) file path\n",
    );
    const servedBundle = dataOf(served).bundle as
      | { sections?: readonly string[]; refusal?: unknown }
      | undefined;
    expect(servedBundle?.refusal).toBeUndefined();
    expect(servedBundle?.sections).toContain("ticket");

    // The on-demand fetch is a local read: a goal fetch performs no tracker read.
    const before = calls.length;
    const fetched = await run(probe, [
      "context",
      "get",
      REF,
      "--section",
      "goal",
      "--role",
      "coder",
    ]);
    expect(fetched.exitCode).toBe(0);
    expect(fetched.stderr).toBe(
      "no resident state service is live: using the offline O(1) file path\n",
    );
    expect(dataOf(fetched).section).toBe("goal");
    expect(calls.length).toBe(before);
  }, 180_000);

  test("the shipped composition records the process finding on an unflagged mapped surface", async () => {
    const probe = await buildProbe();
    const outcome = await run(probe, [
      "review",
      "finding",
      "add",
      REF,
      "--category",
      "code",
      "--materiality",
      "material",
      "--raised-by",
      "reviewer",
      "--round",
      "1",
      "--summary",
      "the projection touches a mapped surface the contract does not flag",
      "--path",
      "packages/core/src/state/projection.ts",
    ]);
    // The landing commits a `commit.telemetry` change-shard record through the
    // invoking state store, so this command performs a genuine state WRITE. With
    // no live service the write falls back to the O(1) file path and prints
    // exactly one warning line (TDR-0090 D6); a read stays silent.
    expect({ exit: outcome.exitCode, stderr: outcome.stderr }).toEqual({
      exit: 0,
      stderr: "no resident state service is live: using the offline O(1) file path\n",
    });
    const processFinding = dataOf(outcome).processFinding as
      | { category?: string; flag?: string; command?: string }
      | undefined;
    expect(processFinding?.category).toBe("process");
    expect(processFinding?.flag).toBe("data");
    expect(String(processFinding?.command)).toContain("contract classify");
  }, 180_000);
});
