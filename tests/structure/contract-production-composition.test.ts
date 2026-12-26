/**
 * TC-COMPOSE-435 — the contract family through the production composition
 * (GH-435 F-3, F-4, F-5, F-11, F-13, F-19, F-22, F-23, F-27, F-29, F-31, F-32,
 * F-33).
 *
 * One real temp checkout (`main-tools` plus a change branch) carries the
 * production inputs the family used to be tested without: `.jaiship/config.yaml`
 * with its command allowlist, the CI workflow the lint mirrors, the register the
 * allocator reads, and a complete pm-notes carrying the milestone expectation.
 * The composed program is driven through `runCli` itself, so the first write,
 * the lint, the preflight and the projections run over the real composition.
 */
import { afterEach, describe, expect, test } from "bun:test";
import {
  appendFileSync,
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  evaluateImpactPins,
  impactBoundsDetail,
  impactPinDetail,
  parseCapsuleEvents,
  recordedAdmissionDecision,
} from "@delivery-os/core";
import {
  type BrandIdentity,
  CAPSULE_MAX_EVENT_PAYLOAD_BYTES,
  COMMAND_TELEMETRY_PARTS,
  COMMAND_TELEMETRY_SCHEMA_ID,
  CONTRACT_MAX_BYTES,
  ERROR_TABLE,
  type ErrorTableEntry,
  STATE_SCHEMA_VERSION,
  STEP_DONE_FENCE_WAIT_MS,
  STEP_DONE_PART_BOUNDS_MS,
  STEP_DONE_TOTAL_BOUND_MS,
} from "@delivery-os/core/contracts";
import { parse as parseYaml } from "yaml";
import type { ProviderTransport } from "../../packages/adapters/src/io/provider-transport";
import { runEntrypoint } from "../../packages/cli/src/entrypoint";
import type { CommandProgram } from "../../packages/cli/src/index";
import { runCli } from "../../packages/cli/src/index";
import {
  createProductionComposer,
  createProductionImpactFacts,
} from "../../packages/cli/src/production";
import { productionStateRoot } from "../fixtures/daemon/mount-harness";
import { createRepository, git } from "../fixtures/projects/temp-repos";
import { independentChecksum } from "../fixtures/state/harness";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";

const REF = "GH-900";
const BRANCH = "feat/GH-900/contract-probe";
const MILESTONE = "M4: test milestone";
const FOLDER = `doc/changes/2026-12/2026-12-04--${REF}--contract-probe`;

let root: string | undefined;
const extraRoots: string[] = [];
const SAVED_ENVIRONMENT = {
  PATH: process.env.PATH,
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
  while (extraRoots.length > 0) {
    const directory = extraRoots.pop();
    if (directory !== undefined) rmSync(directory, { recursive: true, force: true });
  }
  for (const [key, value] of Object.entries(SAVED_ENVIRONMENT)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const CONTRACT_FORM = [
  'schemaVersion: "change.contract.v1"',
  `changeRef: "${REF}"`,
  "revision: 1",
  'generatedBy: "contract set@0.1.0"',
  'title: "the composed probe"',
  'kind: "feature"',
  'changeType: "feat"',
  "deliveryRequest:",
  `  title: "feat(${REF}): the composed probe"`,
  '  description: "The composed probe lands with one declared delivery request."',
  `milestone: "${MILESTONE}"`,
  "goal:",
  '  statement: "the composed probe"',
  "  docs: none",
  "  scope:",
  '    in: ["the probe"]',
  "  nonGoals: []",
  "criteria:",
  '  - {id: "AC-01", type: "example", statement: "the probe runs"}',
  "facts:",
  '  - {id: "VFACT-01", statement: "the delivery profile declares seats",',
  '     check: {kind: "read", target: ".jaiship/config.yaml#provider.profiles.profiles.delivery.seats", observed: "the seats resolve"}}',
  "decisions: {taken: [], openQuestions: []}",
  "proofs:",
  "  obligations:",
  '    - {id: "PROOF-01", criterion: "AC-01", establishes: "the probe runs", observable: "the test result",',
  '       predicate: "it exits zero", method: "test", notProven: "an unrun probe", test: "TC-01",',
  '       expectedOnBase: "red", requiredForMerge: true}',
  "  tests:",
  '    - {id: "TC-01", path: "tests/behaviour/probe.test.ts", case: "the probe runs"}',
  "work:",
  "  phases:",
  '    - {id: "PH-01", title: "Deliver the probe", goal: "the probe lands",',
  '       criteria: ["AC-01"], paths: ["packages/core/src/domain/probe.ts"], dependsOn: [],',
  '       verify: [{argv: ["git", "diff", "--check"], cwd: ".", origin: "author"}],',
  '       steps: [{id: "PH-01-S01", action: "Write the probe", verify: [{gate: "pnpm check"}]}],',
  "       handover: {required: false, nextInputs: []}}",
  "flags: {active: [], removed: [], risks: []}",
  "",
].join("\n");

const CONFIG = [
  "commandPolicy:",
  "  allow:",
  "    - [git, diff]",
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

/** One complete lite pm-notes carrying the milestone expectation (F-5). */
const pmNotes = (): string => {
  const base = readFileSync(
    join(process.cwd(), "tests/fixtures/verify/classification/full/base-complete.yaml"),
    "utf8",
  );
  return `${base.replace("change_id: GH-177", `change_id: ${REF}`)}milestone: "${MILESTONE}"\n`;
};

export type Composition = {
  readonly root: string;
  readonly home: string;
  readonly program: CommandProgram;
  readonly brand: BrandIdentity;
};

/** Build one real checkout with the production inputs and compose the program. */
const buildComposition = async (
  options: { readonly transport?: ProviderTransport; readonly seed?: (repo: string) => void } = {},
): Promise<Composition> => {
  // The production commit seam spawns git with the process environment; the
  // fixture pins it so a host signing config cannot break the commit.
  process.env.GIT_CONFIG_GLOBAL = "/dev/null";
  process.env.GIT_CONFIG_SYSTEM = "/dev/null";
  process.env.GIT_AUTHOR_NAME = "GH-435 fixture";
  process.env.GIT_AUTHOR_EMAIL = "fixture@example.invalid";
  process.env.GIT_COMMITTER_NAME = "GH-435 fixture";
  process.env.GIT_COMMITTER_EMAIL = "fixture@example.invalid";
  mkdirSync(join(process.cwd(), "tmp", "tmpdir"), { recursive: true });
  const base = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh435-contract-prod-"));
  const repo = createRepository(base, "checkout");
  git(repo, ["branch", "-m", "main-tools"]);
  mkdirSync(join(repo, ".jaiship"), { recursive: true });
  writeFileSync(join(repo, ".jaiship/config.yaml"), CONFIG, "utf8");
  mkdirSync(join(repo, ".github/workflows"), { recursive: true });
  writeFileSync(join(repo, ".github/workflows/ci.yml"), CI, "utf8");
  mkdirSync(join(repo, "packages/core/src/domain"), { recursive: true });
  writeFileSync(
    join(repo, "packages/core/src/domain/probe.ts"),
    "export const probe = 1;\n",
    "utf8",
  );
  mkdirSync(join(repo, "doc/planning/concepts"), { recursive: true });
  copyFileSync(
    join(process.cwd(), "doc/planning/concepts/id-prefix-register.yaml"),
    join(repo, "doc/planning/concepts/id-prefix-register.yaml"),
  );
  mkdirSync(join(repo, FOLDER), { recursive: true });
  writeFileSync(join(repo, FOLDER, `chg-${REF}-pm-notes.yaml`), pmNotes(), "utf8");
  options.seed?.(repo);
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", "chore: seed the production inputs"]);
  git(repo, ["checkout", "-B", BRANCH]);
  // No implementation change yet: the contract is written first, so the lint's
  // pre-delivery state is the real one (N-1, N-17).
  const home = join(base, "home");
  mkdirSync(home, { recursive: true });
  const environment = {
    HOME: home,
    PATH: "/usr/bin:/bin",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_SYSTEM: "/dev/null",
  };
  const brand = SYNTHETIC_BRAND;
  const injected =
    options.transport === undefined
      ? {}
      : {
          githubTransport: options.transport,
          // A transport stub resolves no credential; supply a fixed test token
          // so the read reaches the injected transport.
          credentials: {
            resolve: () => ({ ok: true as const, material: { value: "test-token" } }),
          },
          githubInstance: {
            instanceName: "vcs-github",
            systemKind: "vcs" as const,
            baseUrl: "https://github.example.com",
            authMethod: {
              mechanism: "credential-reference" as const,
              reference: {
                referenceName: "github-read",
                sourceKey: { style: "literal" as const, name: "GITHUB_TOKEN" },
              },
            },
          },
          repositoryFacts: { originUrl: "https://github.example.com/acme/probe.git" },
        };
  const program = await createProductionComposer({
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    environment,
    cwd: repo,
    homeDirectory: home,
    workingName: brand.binaryName,
    processId: 4242,
    signalHost: { once: () => undefined, removeListener: () => undefined },
    ...injected,
  })(brand, { command: "contract", groupScoped: false });
  root = repo;
  return { root: repo, home, program: program as CommandProgram, brand };
};

const run = async (
  composition: Composition,
  argv: readonly string[],
): Promise<{ readonly exitCode: number; readonly envelope?: Record<string, unknown> }> => {
  const stdout = bufferSink();
  const stderr = bufferSink();
  const exitCode = await runCli(
    ["--json", ...argv],
    { stdout, stderr },
    {
      brand: composition.brand,
      clock: { now: () => 1 },
      newRunId: () => "run-contract-composition",
      secrets: [],
      program: composition.program,
    },
  );
  const text = stdout.value.trim();
  return {
    exitCode,
    ...(text.length === 0 ? {} : { envelope: JSON.parse(text) as Record<string, unknown> }),
  };
};

const dataOf = (outcome: {
  readonly exitCode: number;
  readonly envelope?: Record<string, unknown>;
}) => outcome.envelope?.data as Record<string, unknown>;

const evidence = async (composition: Composition): Promise<void> => {
  // The write must land through the real primitive: one new commit carrying the
  // contract and its event (F-3).
  const subject = git(composition.root, ["log", "-1", "--format=%s"]).trim();
  const body = git(composition.root, ["log", "-1", "--format=%b"]).trim();
  // GH-521: the area is the scope and the change ref lives in the trailer.
  expect(subject).toMatch(/^[a-z]+\(contract\): /u);
  expect(body).toContain(`Refs: ${REF}`);
  const changed = git(composition.root, ["show", "--name-only", "--format="]).trim();
  expect(changed).toContain(`${FOLDER}/chg-${REF}-contract.yaml`);
  expect(changed).toContain(`${FOLDER}/events.jsonl`);
};

describe("TC-COMPOSE-435 the contract family runs over the production composition", () => {
  test("the first write, the milestone, the lint, the preflight and the projections compose real inputs", async () => {
    const composition = await buildComposition();
    mkdirSync(join(composition.root, "tmp", "forms"), { recursive: true });
    const formPath = join(composition.root, "tmp/forms/form.yaml");
    writeFileSync(formPath, CONTRACT_FORM, "utf8");

    // 1. F-5: a wrong milestone is refused; the refused first write leaves no
    //    contract and no event (F-2 through production).
    const wrongMilestone = join(composition.root, "tmp/forms/wrong-milestone.yaml");
    writeFileSync(
      wrongMilestone,
      CONTRACT_FORM.replace(`milestone: "${MILESTONE}"`, 'milestone: "the wrong one"'),
      "utf8",
    );
    const headBefore = git(composition.root, ["rev-parse", "HEAD"]).trim();
    const refused = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      wrongMilestone,
      "--role",
      "contract-author",
    ]);
    expect(refused.exitCode).not.toBe(0);
    expect(git(composition.root, ["rev-parse", "HEAD"]).trim()).toBe(headBefore);
    // The refused write lands zero bytes and no event (N-17).
    expect(existsSync(join(composition.root, FOLDER, `chg-${REF}-contract.yaml`))).toBe(false);
    expect(existsSync(join(composition.root, FOLDER, "events.jsonl"))).toBe(false);

    // 2. F-3: the first `contract set` lands through the composed runtime with a
    //    repository-relative commit scope; nothing is a stray.
    const written = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      formPath,
      "--role",
      "contract-author",
    ]);
    expect(written.exitCode).toBe(0);
    const writtenData = dataOf(written);
    expect(writtenData.arm).toBe("contract");
    expect(writtenData.revision).toBe(1);
    expect(
      readFileSync(join(composition.root, FOLDER, `chg-${REF}-contract.yaml`), "utf8"),
    ).toContain('title: "the composed probe"');
    await evidence(composition);
    // F-28: the provenance names the writing verb.
    expect(
      readFileSync(join(composition.root, FOLDER, `chg-${REF}-contract.yaml`), "utf8"),
    ).toContain('generatedBy: "contract set@0.1.0"');

    // 3a. N-1: immediately after `contract set`, no declared write path is in
    //     the diff. The lint must pass pre-delivery and disclose the state.
    const preDelivery = await run(composition, ["lint", "change", REF]);
    expect(preDelivery.exitCode).toBe(0);
    const preDeliveryData = dataOf(preDelivery);
    expect(preDeliveryData.verdict).toBe("pass");
    expect(
      (preDeliveryData.warnings as readonly { readonly kind?: string }[]).some(
        (warning) => warning.kind === "change.paths.not-started",
      ),
    ).toBe(true);

    // 3a-bis. N-17: a write carrying a non-allowlisted command is refused with
    //     its declared code, before any byte lands.
    const badForm = join(composition.root, "tmp/forms/bad-command.yaml");
    writeFileSync(
      badForm,
      CONTRACT_FORM.replace(
        `verify: [{argv: ["git", "diff", "--check"], cwd: ".", origin: "author"}],`,
        `verify: [{argv: ["git", "diff", "--check"], cwd: ".", origin: "author"}, {argv: ["rm", "-rf", "/"], cwd: ".", origin: "author"}],`,
      ),
      "utf8",
    );
    const headBeforeBad = git(composition.root, ["rev-parse", "HEAD"]).trim();
    const bad = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      badForm,
      "--role",
      "contract-author",
    ]);
    expect(bad.exitCode).not.toBe(0);
    expect((bad.envelope?.error as { readonly code?: unknown } | undefined)?.code).toBe(
      "change.command.not-allowed",
    );
    expect(git(composition.root, ["rev-parse", "HEAD"]).trim()).toBe(headBeforeBad);

    // 3b. Delivery starts: the declared write path is modified and committed.
    writeFileSync(
      join(composition.root, "packages/core/src/domain/probe.ts"),
      "export const probe = 2;\n",
      "utf8",
    );
    git(composition.root, ["add", "packages/core/src/domain/probe.ts"]);
    git(composition.root, ["commit", "-m", `feat(${REF}): land the probe`]);

    // 3c. F-4, F-11: the lint runs with the merge-base allowlist, the started
    //     diff, the mirrors and the gate names and passes the contract.
    const lint = await run(composition, ["lint", "change", REF]);
    expect(lint.exitCode).toBe(0);
    const lintData = dataOf(lint);
    expect(lintData.verdict).toBe("pass");
    expect((lintData.mirrors as { readonly missing?: readonly string[] }).missing).toEqual([]);

    // 3d. N-2: a later trailer-less evidence commit must not fail the provenance
    //     step; the trailer is read from the contract's own writing commit.
    writeFileSync(join(composition.root, FOLDER, "evidence.md"), "the evidence\n", "utf8");
    git(composition.root, ["add", `${FOLDER}/evidence.md`]);
    git(composition.root, ["commit", "-m", `docs(${REF}): record evidence`]);
    const lintAfterLaterCommit = await run(composition, ["lint", "change", REF]);
    expect(lintAfterLaterCommit.exitCode).toBe(0);
    expect(dataOf(lintAfterLaterCommit).verdict).toBe("pass");

    // 4. F-13: a classification at revision 1 is listed for `--since-revision 1`.
    const classified = await run(composition, [
      "contract",
      "classify",
      REF,
      "--confirm",
      "contract",
      "--role",
      "pm",
    ]);
    expect(classified.exitCode).toBe(0);
    const shown = await run(composition, ["contract", "show", REF, "--since-revision", "1"]);
    expect(shown.exitCode).toBe(0);
    const since = dataOf(shown).since as
      | { readonly classifications?: readonly { readonly flag?: string }[] }
      | undefined;
    expect(since?.classifications?.map((entry) => entry.flag)).toContain("contract");

    // 5. F-19, F-22, F-23, F-33: the preflight resolves the structured anchor,
    //    reads the typed block (absent here), derives the literals and reports
    //    the search caps.
    const preflight = await run(composition, ["preflight", REF]);
    expect(preflight.exitCode).toBe(0);
    const report = dataOf(preflight);
    expect(report.verdict).toBe("pass");
    const checks = report.checks as readonly {
      readonly id: string;
      readonly status: string;
      readonly detail?: string;
    }[];
    expect(checks.find((check) => check.id === "citations")?.status).toBe("pass");
    expect(checks.find((check) => check.id === "typed-block")?.status).toBe("skipped");
    expect(checks.find((check) => check.id === "literals")?.detail).toContain("files read");

    // 6. F-29: a duplicate key names its field, not a bare parse failure.
    const badFolder = `doc/changes/2026-12/2026-12-04--GH-901--duplicate-key`;
    mkdirSync(join(composition.root, badFolder), { recursive: true });
    writeFileSync(
      join(composition.root, badFolder, "chg-GH-901-contract.yaml"),
      `${CONTRACT_FORM}revision: 2\n`,
      "utf8",
    );
    const duplicate = await run(composition, ["contract", "show", "GH-901"]);
    expect(duplicate.exitCode).not.toBe(0);
    const duplicateError = duplicate.envelope?.error as
      | { readonly summary?: unknown; readonly code?: unknown }
      | undefined;
    expect(String(duplicateError?.summary)).toContain("duplicate");
    expect(String(duplicateError?.summary)).toContain("revision");
  }, 30_000);

  test("a writing commit without the trailer fails provenance (N-2)", async () => {
    const composition = await buildComposition();
    mkdirSync(join(composition.root, "tmp", "forms"), { recursive: true });
    const formPath = join(composition.root, "tmp/forms/form.yaml");
    writeFileSync(formPath, CONTRACT_FORM, "utf8");
    const written = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      formPath,
      "--role",
      "contract-author",
    ]);
    expect(written.exitCode).toBe(0);
    // Rewrite the contract's own writing commit without the tool trailer; the
    // stored bytes and the diff are unchanged.
    git(composition.root, ["commit", "--amend", "-m", `docs(${REF}): contract set`]);
    const lint = await run(composition, ["lint", "change", REF]);
    expect(lint.exitCode).toBe(1);
    const error = lint.envelope?.error as { readonly code?: unknown } | undefined;
    expect(error?.code).toBe("change.provenance.missing");
  }, 30_000);
});

describe("TC-10 production lint recognizes a path-synced contract's generatedBy", () => {
  test("production contract path-sync write emits generatedBy contract path-sync@0.1.0 and production lint provenance passes", async () => {
    const composition = await buildComposition();
    mkdirSync(join(composition.root, "tmp", "forms"), { recursive: true });
    const setForm = join(composition.root, "tmp/forms/form.yaml");
    writeFileSync(setForm, CONTRACT_FORM, "utf8");
    const written = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      setForm,
      "--role",
      "contract-author",
    ]);
    expect(written.exitCode).toBe(0);

    // A new existing file becomes the phase's declared path through path-sync.
    const extraPath = "packages/core/src/domain/probe-extra.ts";
    writeFileSync(join(composition.root, extraPath), "export const probeExtra = 1;\n", "utf8");
    git(composition.root, ["add", extraPath]);
    git(composition.root, ["commit", "-m", `feat(${REF}): add the path-sync probe file`]);

    const syncForm = join(composition.root, "tmp/forms/path-sync.yaml");
    writeFileSync(
      syncForm,
      [
        'phase: "PH-01"',
        "add:",
        `  - ${extraPath}`,
        "remove:",
        "  - packages/core/src/domain/probe.ts",
        "",
      ].join("\n"),
      "utf8",
    );
    const synced = await run(composition, [
      "contract",
      "path-sync",
      REF,
      "--from-file",
      syncForm,
      "--role",
      "coder",
    ]);
    expect(synced.exitCode).toBe(0);
    const syncedData = dataOf(synced);
    expect(syncedData.arm).toBe("contract");
    expect(syncedData.revision).toBe(2);
    const contractText = readFileSync(
      join(composition.root, FOLDER, `chg-${REF}-contract.yaml`),
      "utf8",
    );
    expect(contractText).toContain('generatedBy: "contract path-sync@0.1.0"');
    expect(contractText).toContain(extraPath);
    expect(contractText).not.toContain("packages/core/src/domain/probe.ts");

    const lint = await run(composition, ["lint", "change", REF]);
    expect(lint.exitCode).toBe(0);
    const lintData = dataOf(lint);
    expect(lintData.verdict).toBe("pass");
    const steps = lintData.steps as readonly {
      readonly id: string;
      readonly status: string;
    }[];
    expect(steps.find((step) => step.id === "provenance")?.status).toBe("pass");
    const findings = (lintData.findings ?? []) as readonly { readonly code?: string }[];
    expect(findings.some((finding) => finding.code === "change.provenance.missing")).toBe(false);
  }, 30_000);
});

describe("RFIND-15 GH-584 production path-sync --from-diff composition and current HEAD admission wiring", () => {
  test("production --from-diff reads the real diff, attributes the added path and stores a deleted path as delete", async () => {
    const composition = await buildComposition();
    mkdirSync(join(composition.root, "tmp/forms"), { recursive: true });
    const formPath = join(composition.root, "tmp/forms/form.yaml");
    // RFIND-25: the phase keeps a read-only effective path so removing the
    // unmodified write path does not empty PH-01 under the phase-never-empties
    // policy.
    const form = CONTRACT_FORM.replace(
      'paths: ["packages/core/src/domain/probe.ts"]',
      'paths: ["packages/core/src/domain/probe.ts", {path: ".jaiship/config.yaml", access: "read"}]',
    );
    writeFileSync(formPath, form, "utf8");
    const written = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      formPath,
      "--role",
      "contract-author",
    ]);
    expect(written.exitCode, JSON.stringify(written.envelope)).toBe(0);

    const extraPath = "packages/core/src/domain/probe-extra.ts";
    writeFileSync(join(composition.root, extraPath), "export const probeExtra = 1;\n", "utf8");
    rmSync(join(composition.root, "README.md"));
    git(composition.root, ["add", "--", "README.md", extraPath]);
    git(composition.root, [
      "commit",
      "-m",
      `feat(${REF}): add the extra probe\n\nStep: PH-01-S01\nPhase: PH-01\nRole: coder`,
    ]);

    const lintBefore = await run(composition, ["lint", "change", REF]);
    expect(lintBefore.exitCode).toBe(1);
    expect(JSON.stringify(lintBefore.envelope)).toContain("change.paths.out-of-scope");

    const synced = await run(composition, [
      "contract",
      "path-sync",
      REF,
      "--from-diff",
      "--role",
      "coder",
    ]);
    expect(synced.exitCode, JSON.stringify(synced.envelope)).toBe(0);
    const syncedData = dataOf(synced);
    expect(syncedData.arm).toBe("contract");
    expect(syncedData.revision).toBe(2);
    const storedText = readFileSync(
      join(composition.root, FOLDER, `chg-${REF}-contract.yaml`),
      "utf8",
    );
    expect(storedText).toContain(extraPath);
    expect(storedText).toContain('{path: "README.md", edit: "delete"}');
    expect(storedText).not.toContain("packages/core/src/domain/probe.ts");
    const payloads = writtenPayloads(composition.root);
    expect(payloads).toHaveLength(2);
    const reason = String(payloads[1]?.reason ?? "");
    expect(reason).toContain(extraPath);
    expect(reason).toContain("PH-01");
    expect(reason).toContain("README.md");
    expect(reason).toContain("delete");

    const lintAfter = await run(composition, ["lint", "change", REF]);
    expect(lintAfter.exitCode, JSON.stringify(lintAfter.envelope)).toBe(0);
  }, 30_000);

  test("production step done passes current HEAD SHA to admission so a stale path-only lint outcome names lint change", async () => {
    const scratch = await createGH543Scratch({ recorded: "green", lintPathOnly: true });
    const outcome = await run(scratch, [
      "step",
      "done",
      GH543_REF,
      GH543_STEPS[0] as string,
      "--role",
      "coder",
    ]);
    expect(outcome.exitCode).toBe(1);
    const error = outcome.envelope?.error as
      | { readonly code?: unknown; readonly summary?: unknown }
      | undefined;
    expect(error?.code).toBe("change.ref.unresolved");
    expect(String(error?.summary)).toContain(`jaiship lint change ${GH543_REF}`);
    expect(String(error?.summary)).not.toContain("contract path-sync");
  }, 30_000);
});

type TC09Layout = "empty" | "map" | "impact" | "over-cap" | "clearable";

const TC09_PROBE_PATH = "packages/core/src/domain/probe.ts";
const TC09_STALE_PATH = "packages/core/src/domain/tc09-stale.ts";
const TC09_IMPACT_REF_PATH = "tests/tc09-impact-ref.test.ts";
const TC09_IMPACT_SYMBOL = "tc09ImpactProbeSymbol";

const tc09ContractForm = (
  phases: readonly { readonly id: string; readonly paths: readonly string[] }[],
): string => {
  const defaultPhase = [
    '    - {id: "PH-01", title: "Deliver the probe", goal: "the probe lands",',
    '       criteria: ["AC-01"], paths: ["packages/core/src/domain/probe.ts"], dependsOn: [],',
    '       verify: [{argv: ["git", "diff", "--check"], cwd: ".", origin: "author"}],',
    '       steps: [{id: "PH-01-S01", action: "Write the probe", verify: [{gate: "pnpm check"}]}],',
    "       handover: {required: false, nextInputs: []}}",
  ].join("\n");
  const customPhases = phases
    .flatMap((phase) => [
      `    - {id: "${phase.id}", title: "Deliver ${phase.id}", goal: "the ${phase.id} work lands",`,
      `       criteria: ["AC-01"], paths: [${phase.paths.map((path) => `"${path}"`).join(", ")}], dependsOn: [],`,
      '       verify: [{argv: ["git", "diff", "--check"], cwd: ".", origin: "author"}],',
      `       steps: [{id: "${phase.id}-S01", action: "Write the ${phase.id} work", verify: [{gate: "pnpm check"}]}],`,
      "       handover: {required: false, nextInputs: []}}",
    ])
    .join("\n");
  return CONTRACT_FORM.replace(defaultPhase, customPhases);
};

const tc09Events = (eventsPath: string): readonly Record<string, unknown>[] =>
  readFileSync(eventsPath, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as Record<string, unknown>);

const tc09AppendPreflightEvent = (eventsPath: string, head: string): void => {
  const existing = tc09Events(eventsPath);
  const sequence =
    Math.max(
      0,
      ...existing.map((event) => (typeof event.sequence === "number" ? event.sequence : 0)),
    ) + 1;
  const event = {
    schemaId: "delivery.capsule.event.v3",
    sequence,
    eventKey: `tc09-preflight-${head}`,
    workItemRef: REF,
    runId: "fixture-seed",
    kind: "gate.outcome",
    writer: "verify",
    occurredAt: "2026-12-19T00:00:00.000Z",
    payload: {
      gateSet: "change.preflight.v1",
      headSha: head,
      gates: [
        { gateId: "citations", verdict: "pass", reason: "clean" },
        { gateId: "commands", verdict: "skipped", reason: "clean" },
      ],
    },
  };
  writeFileSync(eventsPath, `${JSON.stringify(event)}\n`, { flag: "a" });
};

const tc09CommitPaths = (repo: string, paths: readonly string[], message: string): void => {
  git(repo, ["add", "--", ...paths]);
  git(repo, ["commit", "-m", message]);
};

const createTC09Fixture = async (
  layout: TC09Layout,
): Promise<{
  readonly composition: Composition;
  readonly contractPath: string;
  readonly eventsPath: string;
  readonly head: string;
}> => {
  const composition = await buildComposition({
    seed: (repo) => {
      if (layout === "empty" || layout === "impact") {
        writeFileSync(join(repo, TC09_STALE_PATH), "export const staleProbe = 1;\n", "utf8");
      }
      if (layout === "impact") {
        mkdirSync(join(repo, "tests"), { recursive: true });
        writeFileSync(
          join(repo, TC09_IMPACT_REF_PATH),
          `export const impactRef = ${TC09_IMPACT_SYMBOL};\n`,
          "utf8",
        );
      }
    },
  });
  mkdirSync(join(composition.root, "tmp", "forms"), { recursive: true });
  const formPath = join(composition.root, "tmp", "forms", "tc09-form.yaml");
  const form =
    layout === "empty"
      ? tc09ContractForm([
          { id: "PH-01", paths: [TC09_PROBE_PATH] },
          { id: "PH-02", paths: [TC09_STALE_PATH] },
        ])
      : layout === "impact"
        ? tc09ContractForm([{ id: "PH-01", paths: [TC09_PROBE_PATH, TC09_STALE_PATH] }])
        : CONTRACT_FORM;
  writeFileSync(formPath, form, "utf8");
  const written = await run(composition, [
    "contract",
    "set",
    REF,
    "--from-file",
    formPath,
    "--role",
    "contract-author",
  ]);
  expect(written.exitCode, `contract set for ${layout}: ${JSON.stringify(written.envelope)}`).toBe(
    0,
  );

  const diffMessage = `feat(${REF}): tc09 ${layout} change\n\nStep: PH-01-S01\nPhase: PH-01\nRole: coder`;
  if (layout === "over-cap") {
    const extraPaths = Array.from(
      { length: 60 },
      (_, index) =>
        `packages/core/src/domain/tc09-overcap-${String(index).padStart(2, "0")}-${"x".repeat(80)}.ts`,
    );
    writeFileSync(join(composition.root, TC09_PROBE_PATH), "export const probe = 2;\n", "utf8");
    for (const path of extraPaths) {
      writeFileSync(join(composition.root, path), "export const overcap = 1;\n", "utf8");
    }
    tc09CommitPaths(composition.root, [TC09_PROBE_PATH, ...extraPaths], diffMessage);
  } else if (layout === "clearable") {
    const extraPath = "packages/core/src/domain/probe-extra.ts";
    writeFileSync(join(composition.root, TC09_PROBE_PATH), "export const probe = 2;\n", "utf8");
    writeFileSync(join(composition.root, extraPath), "export const probeExtra = 1;\n", "utf8");
    tc09CommitPaths(composition.root, [TC09_PROBE_PATH, extraPath], diffMessage);
  } else if (layout === "map") {
    writeFileSync(join(composition.root, TC09_PROBE_PATH), "export const probe = 2;\n", "utf8");
    const configPath = join(composition.root, ".jaiship/config.yaml");
    writeFileSync(
      configPath,
      `${readFileSync(configPath, "utf8")}# tc09 live map finding\n`,
      "utf8",
    );
    tc09CommitPaths(composition.root, [TC09_PROBE_PATH, ".jaiship/config.yaml"], diffMessage);
  } else if (layout === "impact") {
    writeFileSync(
      join(composition.root, TC09_PROBE_PATH),
      `export const ${TC09_IMPACT_SYMBOL} = 2;\n`,
      "utf8",
    );
    tc09CommitPaths(composition.root, [TC09_PROBE_PATH], diffMessage);
  } else {
    writeFileSync(join(composition.root, TC09_PROBE_PATH), "export const probe = 2;\n", "utf8");
    tc09CommitPaths(composition.root, [TC09_PROBE_PATH], diffMessage);
  }

  const eventsPath = join(composition.root, FOLDER, `events.jsonl`);
  const contractPath = join(composition.root, FOLDER, `chg-${REF}-contract.yaml`);
  const headBeforePreflight = git(composition.root, ["rev-parse", "HEAD"]).trim();
  tc09AppendPreflightEvent(eventsPath, headBeforePreflight);
  tc09CommitPaths(
    composition.root,
    [eventsPath],
    `chore(${REF}): record the tc09 green preflight fixture\n\nRefs: ${REF}`,
  );
  const head = git(composition.root, ["rev-parse", "HEAD"]).trim();

  const lint = await run(composition, ["lint", "change", REF]);
  expect(
    lint.exitCode,
    `lint for ${layout} should be path-only red: ${JSON.stringify(lint.envelope)}`,
  ).toBe(1);
  const lintEvents = tc09Events(eventsPath).filter((event) => {
    if (event.kind !== "gate.outcome") return false;
    const payload = event.payload as { readonly gateSet?: unknown } | undefined;
    return payload?.gateSet === "change.lint.v1";
  });
  const latest = lintEvents.at(-1);
  expect(latest, `lint outcome for ${layout}`).toBeDefined();
  const payload = latest?.payload as {
    readonly headSha?: unknown;
    readonly gates?: readonly Readonly<Record<string, unknown>>[];
  };
  expect(payload.headSha).toBe(head);
  const nonPassing = (payload.gates ?? []).filter(
    (gate) => gate.verdict !== "pass" && gate.verdict !== "skipped",
  );
  expect(nonPassing).toHaveLength(1);
  expect(nonPassing[0]?.gateId).toBe("paths");
  expect(["change.paths.unmodified", "change.paths.out-of-scope"]).toContain(nonPassing[0]?.reason);
  return { composition, contractPath, eventsPath, head };
};

const tc09Snapshot = (fixture: Awaited<ReturnType<typeof createTC09Fixture>>) => ({
  contract: readFileSync(fixture.contractPath, "utf8"),
  events: readFileSync(fixture.eventsPath, "utf8"),
  head: git(fixture.composition.root, ["rev-parse", "HEAD"]).trim(),
});

describe("TC-09 GH-584 production step done and path-sync --from-diff share one clearability evaluation", () => {
  test("each non-clearable refusal class makes step done admit under preflight and direct --from-diff refuse whole naming its landing route", async () => {
    const expectations: readonly {
      readonly layout: TC09Layout;
      readonly code: string;
      readonly phrases: readonly string[];
    }[] = [
      {
        layout: "empty",
        code: "change.schema.invalid",
        phrases: [
          "PH-02",
          `jaiship contract path-sync ${REF} --from-file --role coder`,
          "include the replacement add path in the same",
        ],
      },
      {
        layout: "map",
        code: "change.schema.invalid",
        phrases: [
          "change.map.protected",
          `.jaiship/config.yaml`,
          `blockers answer ${REF}`,
          "protected-path",
        ],
      },
      {
        layout: "impact",
        code: "change.schema.invalid",
        phrases: [
          "change.impact.undeclared",
          TC09_IMPACT_REF_PATH,
          `jaiship contract path-sync ${REF} --from-file --role coder`,
          "contract revise",
        ],
      },
      {
        layout: "over-cap",
        code: "change.budget.exceeded",
        phrases: [
          `jaiship contract path-sync ${REF} --from-file --role coder`,
          "32",
          "split the moved paths",
        ],
      },
    ];
    for (const expected of expectations) {
      const fixture = await createTC09Fixture(expected.layout);
      const before = tc09Snapshot(fixture);
      const direct = await run(fixture.composition, [
        "contract",
        "path-sync",
        REF,
        "--from-diff",
        "--role",
        "coder",
      ]);
      expect(direct.exitCode, `direct ${expected.layout}`).not.toBe(0);
      const directError = direct.envelope?.error as { readonly code?: unknown } | undefined;
      expect(directError?.code, `direct ${expected.layout} code`).toBe(expected.code);
      const directText = JSON.stringify(direct.envelope ?? {});
      for (const phrase of expected.phrases) {
        expect(directText, `direct ${expected.layout} phrase ${phrase}`).toContain(phrase);
      }
      expect(tc09Snapshot(fixture), `direct ${expected.layout} lands nothing`).toEqual(before);

      const step = await run(fixture.composition, [
        "step",
        "done",
        REF,
        "PH-01-S01",
        "--role",
        "coder",
      ]);
      expect(
        step.exitCode,
        `step done admits for non-clearable ${expected.layout}: ${JSON.stringify(step.envelope?.error ?? step.envelope)}`,
      ).toBe(0);
      const stepText = JSON.stringify(step.envelope ?? {});
      expect(stepText, `step done names no dead-end for ${expected.layout}`).not.toContain(
        `jaiship contract path-sync ${REF} --from-diff`,
      );
    }
  }, 240_000);

  test("a clearable path-only outcome makes step done refuse naming --from-diff, and production holds no private clearability predicate", async () => {
    const productionSource = readFileSync(
      join(process.cwd(), "packages/cli/src/production.ts"),
      "utf8",
    );
    expect(productionSource).toContain("evaluatePathSyncFromDiff({");
    expect(productionSource).not.toContain("pathOnlyMissClearableOf");
    expect(productionSource).not.toContain("emptiedPhaseOfRemovals");

    const fixture = await createTC09Fixture("clearable");
    const before = tc09Snapshot(fixture);
    const step = await run(fixture.composition, [
      "step",
      "done",
      REF,
      "PH-01-S01",
      "--role",
      "coder",
    ]);
    expect(step.exitCode).toBe(1);
    const error = step.envelope?.error as
      | { readonly code?: unknown; readonly summary?: unknown }
      | undefined;
    expect(error?.code).toBe("change.ref.unresolved");
    const text = JSON.stringify(step.envelope ?? {});
    expect(text).toContain(`jaiship contract path-sync ${REF} --from-diff --role coder`);
    expect(text).toMatch(/RFIND-[0-9]{2}/u);
    expect(tc09Snapshot(fixture)).toEqual(before);
  }, 120_000);
});

describe("TC-COMPOSE-435 the composed tracker read, a refused commit and the owner-answer gate (R-8, N-17)", () => {
  test("a present typed block is read through the composed tracker over an injected transport (R-8)", async () => {
    const requests: string[] = [];
    const issue = {
      number: 900,
      title: "the composed probe",
      state: "open",
      milestone: { title: MILESTONE },
    };
    const comments = [
      {
        id: 1,
        body: "```typed-block\n- {id: TB-1, statement: the probe runs}\n```",
        user: { login: "owner" },
      },
    ];
    const transport = {
      send: async (request: { readonly url: string }) => {
        requests.push(request.url);
        if (request.url.endsWith("/issues/900")) return { status: 200, body: issue };
        if (request.url.includes("/issues/900/comments")) return { status: 200, body: comments };
        throw new Error(`unfixtured provider request ${request.url}`);
      },
    };
    const composition = await buildComposition({
      transport: transport as ProviderTransport,
    });
    mkdirSync(join(composition.root, "tmp", "forms"), { recursive: true });
    const formPath = join(composition.root, "tmp/forms/form.yaml");
    writeFileSync(formPath, CONTRACT_FORM, "utf8");
    const written = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      formPath,
      "--role",
      "contract-author",
    ]);
    expect(written.exitCode).toBe(0);

    const preflight = await run(composition, ["preflight", REF]);
    expect(preflight.exitCode).toBe(0);
    const report = dataOf(preflight);
    const checks = report.checks as readonly {
      readonly id: string;
      readonly status: string;
      readonly subject?: string;
      readonly detail?: string;
    }[];
    // A present block reaches the obligation check through the real adapter
    // rather than being reported absent.
    const typedCheck = checks.find((check) => check.id === "typed-block");
    expect(requests.length).toBeGreaterThan(0);
    expect(typedCheck).toMatchObject({ status: "pass" });
  }, 30_000);

  test("a refused commit leaves zero bytes and no event through the composition (N-17)", async () => {
    const composition = await buildComposition();
    mkdirSync(join(composition.root, "tmp", "forms"), { recursive: true });
    const formPath = join(composition.root, "tmp/forms/form.yaml");
    writeFileSync(formPath, CONTRACT_FORM, "utf8");
    const written = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      formPath,
      "--role",
      "contract-author",
    ]);
    expect(written.exitCode).toBe(0);
    const bytesBefore = readFileSync(
      join(composition.root, FOLDER, `chg-${REF}-contract.yaml`),
      "utf8",
    );
    const eventsBefore = readFileSync(join(composition.root, FOLDER, "events.jsonl"), "utf8");
    const headBefore = git(composition.root, ["rev-parse", "HEAD"]).trim();

    const addPath = join(composition.root, "tmp/forms/add.yaml");
    writeFileSync(
      addPath,
      '{item: {type: "example", statement: "the refused-commit criterion"}}\n',
      "utf8",
    );
    // An empty git identity makes the commit primitive refuse the commit.
    const savedName = process.env.GIT_AUTHOR_NAME;
    const savedEmail = process.env.GIT_AUTHOR_EMAIL;
    const savedCommitter = process.env.GIT_COMMITTER_NAME;
    const savedCommitterEmail = process.env.GIT_COMMITTER_EMAIL;
    process.env.GIT_AUTHOR_NAME = "";
    process.env.GIT_AUTHOR_EMAIL = "";
    process.env.GIT_COMMITTER_NAME = "";
    process.env.GIT_COMMITTER_EMAIL = "";
    let refused: Awaited<ReturnType<typeof run>>;
    try {
      refused = await run(composition, [
        "contract",
        "add",
        REF,
        "--section",
        "criteria",
        "--from-file",
        addPath,
        "--role",
        "contract-author",
      ]);
    } finally {
      process.env.GIT_AUTHOR_NAME = savedName;
      process.env.GIT_AUTHOR_EMAIL = savedEmail;
      process.env.GIT_COMMITTER_NAME = savedCommitter;
      process.env.GIT_COMMITTER_EMAIL = savedCommitterEmail;
    }
    expect(refused.exitCode).not.toBe(0);
    const code = (refused.envelope?.error as { readonly code?: unknown } | undefined)?.code;
    expect(String(code)).toMatch(/^commit\./u);
    // The commit failure rolls the whole write back: zero bytes, no event, same HEAD.
    expect(readFileSync(join(composition.root, FOLDER, `chg-${REF}-contract.yaml`), "utf8")).toBe(
      bytesBefore,
    );
    expect(readFileSync(join(composition.root, FOLDER, "events.jsonl"), "utf8")).toBe(eventsBefore);
    expect(git(composition.root, ["rev-parse", "HEAD"]).trim()).toBe(headBefore);
  }, 30_000);

  test("removing an owner flag without an owner answer is refused through the composition (N-17)", async () => {
    const composition = await buildComposition();
    mkdirSync(join(composition.root, "tmp", "forms"), { recursive: true });
    const formPath = join(composition.root, "tmp/forms/form.yaml");
    writeFileSync(formPath, CONTRACT_FORM, "utf8");
    const written = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      formPath,
      "--role",
      "contract-author",
    ]);
    expect(written.exitCode).toBe(0);
    const confirmed = await run(composition, [
      "contract",
      "classify",
      REF,
      "--confirm",
      "security",
      "--role",
      "owner",
    ]);
    expect(confirmed.exitCode).toBe(0);
    const removed = await run(composition, [
      "contract",
      "classify",
      REF,
      "--remove",
      "security",
      "--role",
      "owner",
    ]);
    expect(removed.exitCode).not.toBe(0);
    const error = removed.envelope?.error as
      | { readonly code?: unknown; readonly summary?: unknown }
      | undefined;
    expect(error?.code).toBe("change.role.forbidden");
    expect(String(error?.summary)).toContain("owner's answer");
  }, 30_000);
});

/**
 * Q-2 and Q-3 through the production composition: a milestone-carrying
 * earlier-shape ledger converts, and both the dry run and the real run answer
 * their declared success through `runCli` (never `fallback.internal`).
 */
const EARLIER_REF = "GH-902";
const EARLIER_FOLDER = `doc/changes/2026-12/2026-12-04--${EARLIER_REF}--earlier-shape`;

const EARLIER_SPEC = [
  "# CHANGE SPECIFICATION",
  "",
  "## 1. SUMMARY",
  "",
  "One change converts its earlier files into one contract.",
  "",
  "## 17. ACCEPTANCE CRITERIA",
  "",
  "| ID | Criterion | Linked |",
  "|----|-----------|--------|",
  "| AC-01 | the first criterion | F-1 |",
  "",
].join("\n");

const EARLIER_TEST_PLAN = [
  "# CHANGE TEST PLAN",
  "",
  "#### TC-01 - the conversion is one commit",
  "",
  "**Test file**: `tests/behaviour/probe.test.ts`",
  '**Case**: `"the probe converts"`',
  "",
].join("\n");

const EARLIER_PLAN = [
  "schemaVersion: delivery.plan.v1",
  `workItemRef: "${EARLIER_REF}"`,
  "tier:",
  '  name: "full"',
  "phases:",
  "  - id: 1",
  '    title: "Write the contract"',
  "    kind: delivery",
  '    summary: "the earlier phase lands"',
  "    scope:",
  "      files:",
  '        - "packages/core/src/domain/probe.ts"',
  "      folders: []",
  "    criteria:",
  '      - "AC-01"',
  "    verify:",
  '      - "bun test tests/behaviour/probe.test.ts"',
  "    dependsOn: []",
  "",
].join("\n");

const EARLIER_NOTES = `variant: "full"\nmilestone: "${MILESTONE}"\n`;

describe("TC-COMPOSE-435 state migrate through the production composition (Q-2, Q-3)", () => {
  test("a milestone-carrying ledger converts and both runs answer success through runCli", async () => {
    const composition = await buildComposition();
    mkdirSync(join(composition.root, EARLIER_FOLDER), { recursive: true });
    writeFileSync(
      join(composition.root, EARLIER_FOLDER, `chg-${EARLIER_REF}-spec.md`),
      EARLIER_SPEC,
      "utf8",
    );
    writeFileSync(
      join(composition.root, EARLIER_FOLDER, `chg-${EARLIER_REF}-test-plan.md`),
      EARLIER_TEST_PLAN,
      "utf8",
    );
    writeFileSync(
      join(composition.root, EARLIER_FOLDER, `chg-${EARLIER_REF}-plan.yaml`),
      EARLIER_PLAN,
      "utf8",
    );
    writeFileSync(
      join(composition.root, EARLIER_FOLDER, `chg-${EARLIER_REF}-pm-notes.yaml`),
      EARLIER_NOTES,
      "utf8",
    );
    git(composition.root, ["add", "-A"]);
    git(composition.root, ["commit", "-m", `docs(${EARLIER_REF}): seed the earlier shape`]);
    const before = git(composition.root, ["rev-parse", "HEAD"]).trim();

    // Q-2: the dry run is success data and prints its mapping; it writes nothing.
    const dry = await run(composition, ["state", "migrate", EARLIER_REF, "--dry-run"]);
    expect(dry.exitCode).toBe(0);
    const dryData = dataOf(dry);
    expect(dryData.arm).toBe("change");
    expect(dryData.dryRun).toBe(true);
    expect(dryData.writtenBytes).toBe(0);
    expect((dryData.mapping as readonly unknown[]).length).toBeGreaterThan(0);
    expect(git(composition.root, ["rev-parse", "HEAD"]).trim()).toBe(before);

    // Q-2 and Q-3: the real run reports its success data, commits, and places the
    // ledger's milestone verbatim (no synthetic "the ticket carries no milestone").
    const applied = await run(composition, ["state", "migrate", EARLIER_REF]);
    expect(applied.exitCode).toBe(0);
    const appliedData = dataOf(applied);
    expect(appliedData.arm).toBe("change");
    expect(typeof appliedData.commitSha).toBe("string");
    expect(git(composition.root, ["rev-parse", "HEAD"]).trim()).toBe(String(appliedData.commitSha));
    const stored = readFileSync(
      join(composition.root, EARLIER_FOLDER, `chg-${EARLIER_REF}-contract.yaml`),
      "utf8",
    );
    expect(stored).toContain(`milestone: "${MILESTONE}"`);

    // S-1 (DM-1, AC-F1-8): the conversion writes the compact form, so the lint
    // the documented flow runs next accepts the stored form. It reaches the
    // proof join and reports the earlier shape's own missing obligation, never
    // `change.canonical.diverges`; the verify slot is a citation, not an inline
    // command.
    expect(stored).not.toContain("origin: author");
    expect(stored).toContain("cmd-01");
    const linted = await run(composition, ["lint", "change", EARLIER_REF]);
    const lintError = linted.envelope?.error as { readonly code?: unknown } | undefined;
    expect(lintError?.code).toBe("change.coverage.missing");
    const lintDetail = linted.envelope?.detail as
      | {
          readonly report?: {
            readonly reachedStep?: unknown;
            readonly findings?: readonly { readonly code?: unknown }[];
          };
        }
      | undefined;
    expect(lintDetail?.report?.reachedStep).toBe("proof-join");
    expect(lintDetail?.report?.findings?.map((finding) => finding.code)).toEqual([
      "change.coverage.missing",
    ]);
  }, 30_000);

  test("a none ledger converts when the tracker is unreadable through the composition (S-2)", async () => {
    // S-2 (DEC-21, AC-F1-1): a pm-notes `none` is the exemption's meaning, not a
    // milestone title. An unreadable tracker yields no expectation, so the
    // conversion applies no rule and no refusal states a fact nobody read.
    const transport = {
      send: async (request: { readonly url: string }) => {
        if (/\/issues\/[0-9]+\/comments/u.test(request.url)) return { status: 200, body: [] };
        if (/\/issues\/[0-9]+/u.test(request.url)) {
          return { status: 500, body: { message: "the tracker is unavailable" } };
        }
        throw new Error(`unfixtured provider request ${request.url}`);
      },
    };
    const composition = await buildComposition({
      transport: transport as ProviderTransport,
    });
    mkdirSync(join(composition.root, EARLIER_FOLDER), { recursive: true });
    writeFileSync(
      join(composition.root, EARLIER_FOLDER, `chg-${EARLIER_REF}-spec.md`),
      EARLIER_SPEC,
      "utf8",
    );
    writeFileSync(
      join(composition.root, EARLIER_FOLDER, `chg-${EARLIER_REF}-test-plan.md`),
      EARLIER_TEST_PLAN,
      "utf8",
    );
    writeFileSync(
      join(composition.root, EARLIER_FOLDER, `chg-${EARLIER_REF}-plan.yaml`),
      EARLIER_PLAN,
      "utf8",
    );
    writeFileSync(
      join(composition.root, EARLIER_FOLDER, `chg-${EARLIER_REF}-pm-notes.yaml`),
      'variant: "full"\nmilestone: "none"\n',
      "utf8",
    );
    git(composition.root, ["add", "-A"]);
    git(composition.root, ["commit", "-m", `docs(${EARLIER_REF}): seed the none ledger`]);

    const applied = await run(composition, ["state", "migrate", EARLIER_REF]);
    expect(applied.exitCode).toBe(0);
    const stored = readFileSync(
      join(composition.root, EARLIER_FOLDER, `chg-${EARLIER_REF}-contract.yaml`),
      "utf8",
    );
    expect(stored).toContain("milestone: none");

    // The lint the flow runs next reads the same unread source: no milestone
    // rule is applied and the exemption is accepted, disclosed as unread.
    const linted = await run(composition, ["lint", "change", EARLIER_REF]);
    const lintError = linted.envelope?.error as { readonly code?: unknown } | undefined;
    expect(lintError?.code).toBe("change.coverage.missing");
    const lintDetail = linted.envelope?.detail as
      | { readonly report?: { readonly disclosures?: readonly string[] } }
      | undefined;
    expect(lintDetail?.report?.disclosures).toEqual([
      "the milestone source is unreadable; the milestone rule was not applied",
    ]);

    // The preflight composes the same resolver: it applies no milestone rule on
    // the unread fact and discloses that it did not, beside whatever the
    // migrated change's own missing obligation reports.
    const preflight = await run(composition, ["preflight", EARLIER_REF]);
    const preflightDetail = preflight.envelope?.detail as
      | { readonly report?: { readonly disclosures?: readonly string[] } }
      | undefined;
    expect(preflightDetail?.report?.disclosures).toEqual([
      "the milestone source is unreadable; the milestone rule was not applied",
    ]);
  }, 30_000);
});

/** A full-document set form with the given author-named criteria and tests. */
const composedForm = (
  criteriaIds: readonly string[],
  testCount: number,
  namedTests = true,
): string => {
  const tests = Array.from({ length: testCount }, (_, index) => {
    const id = `id: "TC-${String(index + 1).padStart(3, "0")}", `;
    return `    - {${namedTests ? id : ""}path: "tests/behaviour/probe.test.ts", case: "case ${String(index + 1)}"}`;
  });
  return [
    'schemaVersion: "change.contract.v1"',
    `changeRef: "${REF}"`,
    "revision: 1",
    'generatedBy: "contract set@0.1.0"',
    'title: "the composed probe"',
    'kind: "feature"',
    'changeType: "feat"',
    "deliveryRequest:",
    `  title: "feat(${REF}): the composed probe"`,
    '  description: "The composed probe lands with one declared delivery request."',
    `milestone: "${MILESTONE}"`,
    "goal:",
    '  statement: "the composed probe"',
    "  docs: none",
    "  scope:",
    '    in: ["the probe"]',
    "  nonGoals: []",
    "criteria:",
    ...criteriaIds.map(
      (id, index) =>
        `  - {id: "${id}", type: "example", statement: "the criterion ${String(index + 1)}"}`,
    ),
    "facts: []",
    "decisions: {taken: [], openQuestions: []}",
    "proofs:",
    "  obligations: []",
    testCount === 0 ? "  tests: []" : "  tests:",
    ...tests,
    "work:",
    "  phases:",
    '    - {id: "PH-01", title: "Deliver the probe", goal: "the probe lands",',
    '       criteria: ["AC-01"], paths: ["packages/core/src/domain/probe.ts"], dependsOn: [],',
    '       verify: [{argv: ["git", "diff", "--check"], cwd: ".", origin: "author"}],',
    '       steps: [{id: "PH-01-S01", action: "Write the probe", verify: [{gate: "pnpm check"}]}],',
    "       handover: {required: false, nextInputs: []}}",
    "flags: {active: [], removed: [], risks: []}",
    "",
  ].join("\n");
};

/** A full set form with many scope entries and a goal statement of a given length. */
const boundaryForm = (scopeItems: number, statementLength: number): string =>
  [
    'schemaVersion: "change.contract.v1"',
    `changeRef: "${REF}"`,
    "revision: 1",
    'generatedBy: "contract set@0.1.0"',
    'title: "the composed boundary"',
    'kind: "feature"',
    'changeType: "feat"',
    "deliveryRequest:",
    `  title: "feat(${REF}): the composed probe"`,
    '  description: "The composed probe lands with one declared delivery request."',
    `milestone: "${MILESTONE}"`,
    "goal:",
    `  statement: "${"x".repeat(statementLength)}"`,
    "  docs: none",
    "  scope:",
    "    in:",
    ...Array.from({ length: scopeItems }, (_, index) => `      - "the interface ${String(index)}"`),
    "  nonGoals: []",
    "criteria:",
    '  - {id: "AC-01", type: "example", statement: "the probe runs"}',
    "facts: []",
    "decisions: {taken: [], openQuestions: []}",
    "proofs: {obligations: [], tests: []}",
    "work:",
    "  phases:",
    '    - {id: "PH-01", title: "Deliver the probe", goal: "the probe lands",',
    '       criteria: ["AC-01"], paths: ["packages/core/src/domain/probe.ts"], dependsOn: [],',
    '       verify: [{argv: ["git", "diff", "--check"], cwd: ".", origin: "author"}],',
    '       steps: [{id: "PH-01-S01", action: "Write the probe", verify: [{gate: "pnpm check"}]}],',
    "       handover: {required: false, nextInputs: []}}",
    "flags: {active: [], removed: [], risks: []}",
    "",
  ].join("\n");

/** An earlier-shape specification with `count` criteria rows (2-digit ids). */
const bigEarlierSpec = (count: number): string =>
  [
    "# CHANGE SPECIFICATION",
    "",
    "## 1. SUMMARY",
    "",
    "One change converts its earlier files into one contract.",
    "",
    "## 17. ACCEPTANCE CRITERIA",
    "",
    "| ID | Criterion | Linked |",
    "|----|-----------|--------|",
    ...Array.from(
      { length: count },
      (_, index) =>
        `| AC-${String(index + 1).padStart(2, "0")} | the criterion ${String(index + 1)} | F-1 |`,
    ),
    "",
  ].join("\n");

/** An earlier-shape test plan with `count` TC blocks the conversion names. */
const bigEarlierTestPlan = (count: number): string =>
  [
    "# CHANGE TEST PLAN",
    "",
    ...Array.from({ length: count }, (_, index) => {
      const id = `TC-${String(index + 1).padStart(3, "0")}`;
      return [
        `#### ${id} - the case ${String(index + 1)}`,
        "",
        "**Test file**: `tests/behaviour/probe.test.ts`",
        `**Case**: \`"the case ${String(index + 1)}"\``,
        "",
      ].join("\n");
    }),
  ].join("\n");

/** The applied `contract.written` payloads, in order, read from the capsule. */
const writtenPayloads = (root: string): readonly Record<string, unknown>[] => {
  const path = join(root, FOLDER, "events.jsonl");
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as { readonly kind?: string; readonly payload?: unknown })
    .filter((event) => event.kind === "contract.written")
    .map((event) => (event.payload ?? {}) as Record<string, unknown>);
};

describe("TC-COMPOSE-435 the write payload names only the identifiers new to the history (T-3, T-4)", () => {
  test("a contract above the old one-pass ceiling lands through the composed write", async () => {
    const composition = await buildComposition();
    mkdirSync(join(composition.root, "tmp/forms"), { recursive: true });
    const formPath = join(composition.root, "tmp/forms/above-ceiling.yaml");
    // 130 author-named tests plus AC-01, PH-01 and PH-01-S01: well above the
    // pre-round one-pass ceiling of about 120 stored identifiers.
    writeFileSync(formPath, composedForm(["AC-01"], 130), "utf8");

    const written = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      formPath,
      "--role",
      "contract-author",
    ]);
    expect(written.exitCode).toBe(0);
    expect(dataOf(written).revision).toBe(1);

    const payloads = writtenPayloads(composition.root);
    expect(payloads).toHaveLength(1);
    const payload = payloads[0] ?? {};
    const stored = Array.isArray(payload.storedIds)
      ? payload.storedIds.filter((entry): entry is string => typeof entry === "string")
      : [];
    const allocated = Array.isArray(payload.allocations) ? payload.allocations : [];
    // T-3: every identifier is author-named, so the delta carries all of them
    // and nothing was allocated; the identifier count is above the old ceiling
    // while the payload stays under the 4 KiB cap.
    expect(stored.length + allocated.length).toBeGreaterThan(120);
    expect(allocated).toHaveLength(0);
    expect(new Set(stored).size).toBe(stored.length);
    expect(JSON.stringify(payload).length).toBeLessThanOrEqual(CAPSULE_MAX_EVENT_PAYLOAD_BYTES);
  }, 30_000);

  test("contract ids after an author-named identifier is reported by the shipped reader (T-4)", async () => {
    const composition = await buildComposition();
    mkdirSync(join(composition.root, "tmp/forms"), { recursive: true });
    const firstPath = join(composition.root, "tmp/forms/named-first.yaml");
    writeFileSync(firstPath, composedForm(["AC-01", "AC-02"], 0), "utf8");

    const first = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      firstPath,
      "--role",
      "contract-author",
    ]);
    expect(first.exitCode).toBe(0);

    // The shipped `contract ids` reads the production history, not a harness
    // copy: AC-02 is author-named at revision 1 and is reported at 1.
    const firstIds = await run(composition, ["contract", "ids", REF]);
    expect(firstIds.exitCode).toBe(0);
    const firstRows = dataOf(firstIds).identifiers as readonly {
      readonly id: string;
      readonly revision: number;
    }[];
    expect(firstRows.find((row) => row.id === "AC-02")?.revision).toBe(1);

    const nextPath = join(composition.root, "tmp/forms/named-next.yaml");
    writeFileSync(
      nextPath,
      [
        "criteria:",
        '  - {id: "AC-01", type: "example", statement: "the criterion 1"}',
        '  - {id: "AC-02", type: "example", statement: "the criterion 2"}',
        '  - {id: "AC-09", type: "example", statement: "named at revision 2"}',
        "",
      ].join("\n"),
      "utf8",
    );
    const second = await run(composition, [
      "contract",
      "set",
      REF,
      "--section",
      "criteria",
      "--from-file",
      nextPath,
      "--role",
      "contract-author",
    ]);
    expect(second.exitCode).toBe(0);
    expect(dataOf(second).revision).toBe(2);

    const laterIds = await run(composition, ["contract", "ids", REF]);
    expect(laterIds.exitCode).toBe(0);
    const laterRows = dataOf(laterIds).identifiers as readonly {
      readonly id: string;
      readonly revision: number;
    }[];
    // The first store is stable and only the new identifier lands at revision 2.
    expect(laterRows.find((row) => row.id === "AC-02")?.revision).toBe(1);
    expect(laterRows.find((row) => row.id === "AC-09")?.revision).toBe(2);
  }, 30_000);

  test("a payload over the capsule cap answers the declared change.budget.exceeded identity", async () => {
    const composition = await buildComposition();
    mkdirSync(join(composition.root, "tmp/forms"), { recursive: true });
    const formPath = join(composition.root, "tmp/forms/over-cap.yaml");
    // 160 id-less tests are minted in one write, so the allocations alone exceed
    // the 4 KiB per-event payload cap: the mapping stays reachable and must
    // classify as the author's, not as a platform fault.
    writeFileSync(formPath, composedForm(["AC-01"], 160, false), "utf8");
    const headBefore = git(composition.root, ["rev-parse", "HEAD"]).trim();

    const refused = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      formPath,
      "--role",
      "contract-author",
    ]);
    expect(refused.exitCode).not.toBe(0);
    const error = refused.envelope?.error as
      | {
          readonly code?: unknown;
          readonly category?: unknown;
          readonly consequence?: unknown;
          readonly summary?: unknown;
        }
      | undefined;
    // T-3: the declared `change.budget.exceeded` identity (user, not_landed),
    // never `fallback.internal` with consequence `unknown`, and the summary
    // names the cap and the split.
    expect(error?.code).toBe("change.budget.exceeded");
    expect(error?.category).toBe("user");
    expect(error?.consequence).toBe("not_landed");
    expect(String(error?.summary)).toContain(String(CAPSULE_MAX_EVENT_PAYLOAD_BYTES));
    expect(String(error?.summary)).toContain("split the write");
    expect(git(composition.root, ["rev-parse", "HEAD"]).trim()).toBe(headBefore);
    expect(existsSync(join(composition.root, FOLDER, `chg-${REF}-contract.yaml`))).toBe(false);
  }, 30_000);
});

describe("TC-COMPOSE-435 the contract cap is the declared 256 KiB, not the config node budget (U-1)", () => {
  test("a large contract above the configuration node budget parses and lands", async () => {
    const composition = await buildComposition();
    mkdirSync(join(composition.root, "tmp", "forms"), { recursive: true });
    const formPath = join(composition.root, "tmp/forms/large.yaml");
    // 3,000 scope entries are about 3,000 parser visits, above the configuration
    // parser's 2,048-node budget and well below the 256 KiB cap.
    writeFileSync(formPath, boundaryForm(3_000, 20), "utf8");

    const written = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      formPath,
      "--role",
      "contract-author",
    ]);
    expect(written.exitCode).toBe(0);
    expect(dataOf(written).revision).toBe(1);
    const storedPath = join(composition.root, FOLDER, `chg-${REF}-contract.yaml`);
    const stored = readFileSync(storedPath, "utf8");
    expect(new TextEncoder().encode(stored).length).toBeLessThan(CONTRACT_MAX_BYTES);

    // The reader parses the stored document: `contract show` names its revision.
    const shown = await run(composition, ["contract", "show", REF]);
    expect(shown.exitCode).toBe(0);
    expect(dataOf(shown).revision).toBe(1);
  }, 30_000);

  test("a write past the declared cap refuses with a typed code and leaves the stored document readable", async () => {
    const composition = await buildComposition();
    mkdirSync(join(composition.root, "tmp", "forms"), { recursive: true });
    const smallPath = join(composition.root, "tmp/forms/small.yaml");
    writeFileSync(smallPath, CONTRACT_FORM, "utf8");
    const first = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      smallPath,
      "--role",
      "contract-author",
    ]);
    expect(first.exitCode).toBe(0);
    const storedPath = join(composition.root, FOLDER, `chg-${REF}-contract.yaml`);
    const storedBefore = readFileSync(storedPath, "utf8");
    const headBefore = git(composition.root, ["rev-parse", "HEAD"]).trim();

    const overPath = join(composition.root, "tmp/forms/over-cap.yaml");
    writeFileSync(overPath, boundaryForm(1, CONTRACT_MAX_BYTES), "utf8");
    const refused = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      overPath,
      "--role",
      "contract-author",
    ]);
    expect(refused.exitCode).not.toBe(0);
    const error = refused.envelope?.error as
      | {
          readonly code?: unknown;
          readonly consequence?: unknown;
          readonly summary?: unknown;
        }
      | undefined;
    expect(error?.code).toBe("change.budget.exceeded");
    expect(error?.consequence).toBe("not_landed");
    expect(String(error?.summary)).toContain("nothing is truncated");
    // The stored document is byte-identical and still readable.
    expect(readFileSync(storedPath, "utf8")).toBe(storedBefore);
    expect(git(composition.root, ["rev-parse", "HEAD"]).trim()).toBe(headBefore);
    const shown = await run(composition, ["contract", "show", REF]);
    expect(shown.exitCode).toBe(0);
    expect(dataOf(shown).revision).toBe(1);
  }, 30_000);
});

describe("TC-COMPOSE-435 a conversion past the capsule payload cap refuses through the composition (U-2)", () => {
  test("a conversion whose own event exceeds the capsule cap answers the declared identity", async () => {
    const composition = await buildComposition();
    const bigFolder = `doc/changes/2026-12/2026-12-04--${EARLIER_REF}--large-earlier`;
    mkdirSync(join(composition.root, bigFolder), { recursive: true });
    const specPath = join(composition.root, bigFolder, `chg-${EARLIER_REF}-spec.md`);
    const testPlanPath = join(composition.root, bigFolder, `chg-${EARLIER_REF}-test-plan.md`);
    writeFileSync(specPath, bigEarlierSpec(99), "utf8");
    writeFileSync(testPlanPath, bigEarlierTestPlan(400), "utf8");
    writeFileSync(
      join(composition.root, bigFolder, `chg-${EARLIER_REF}-plan.yaml`),
      EARLIER_PLAN,
      "utf8",
    );
    writeFileSync(
      join(composition.root, bigFolder, `chg-${EARLIER_REF}-pm-notes.yaml`),
      EARLIER_NOTES,
      "utf8",
    );
    git(composition.root, ["add", "-A"]);
    git(composition.root, ["commit", "-m", `docs(${EARLIER_REF}): seed the large earlier shape`]);
    const headBefore = git(composition.root, ["rev-parse", "HEAD"]).trim();

    const refused = await run(composition, ["state", "migrate", EARLIER_REF]);
    expect(refused.exitCode).not.toBe(0);
    const error = refused.envelope?.error as
      | {
          readonly code?: unknown;
          readonly consequence?: unknown;
          readonly summary?: unknown;
        }
      | undefined;
    expect(error?.code).toBe("change.budget.exceeded");
    expect(error?.consequence).toBe("not_landed");
    expect(String(error?.summary)).toContain(String(CAPSULE_MAX_EVENT_PAYLOAD_BYTES));
    expect(String(error?.summary)).toContain("cannot be split by section");
    expect(git(composition.root, ["rev-parse", "HEAD"]).trim()).toBe(headBefore);
    expect(existsSync(join(composition.root, bigFolder, `chg-${EARLIER_REF}-contract.yaml`))).toBe(
      false,
    );
  }, 30_000);
});

const GH530_REF = "GH-930";
const GH530_FOLDER = `doc/changes/2026-12/2026-12-15--${GH530_REF}--recovery-probe`;
const GH530_GUIDANCE = (folder: string): string =>
  `Read the existing artifacts in ${folder}, then recreate the change through jaiship commands without hand-editing tool-owned state.`;

type GH530FixtureKind = "legacy" | "schema-version" | "corrupt-yaml" | "missing-contract";

type GH530Surface = { readonly name: string; readonly argv: readonly string[] };

type GH530Error = {
  readonly code?: unknown;
  readonly category?: unknown;
  readonly retryable?: unknown;
  readonly consequence?: unknown;
  readonly remediationHint?: unknown;
  readonly summary?: unknown;
};

const gh530Surfaces = (ref: string): readonly GH530Surface[] => [
  { name: "contract show", argv: ["contract", "show", ref] },
  { name: "workflow status", argv: ["workflow", "status", ref] },
  { name: "lint change", argv: ["lint", "change", ref] },
  { name: "preflight", argv: ["preflight", ref] },
  { name: "brief change", argv: ["brief", "change", ref] },
];

const gh530ContractForm = (schemaVersion: string): string =>
  CONTRACT_FORM.replaceAll(REF, GH530_REF).replace(
    'schemaVersion: "change.contract.v1"',
    `schemaVersion: "${schemaVersion}"`,
  );

const seedGH530Folder = (composition: Composition, kind: GH530FixtureKind): string => {
  const folder = GH530_FOLDER;
  mkdirSync(join(composition.root, folder), { recursive: true });
  if (kind === "legacy") {
    writeFileSync(join(composition.root, folder, `chg-${GH530_REF}-spec.md`), EARLIER_SPEC, "utf8");
    writeFileSync(
      join(composition.root, folder, `chg-${GH530_REF}-plan.yaml`),
      EARLIER_PLAN.replaceAll(EARLIER_REF, GH530_REF),
      "utf8",
    );
    writeFileSync(
      join(composition.root, folder, `chg-${GH530_REF}-test-plan.md`),
      EARLIER_TEST_PLAN,
      "utf8",
    );
    writeFileSync(
      join(composition.root, folder, `chg-${GH530_REF}-pm-notes.yaml`),
      EARLIER_NOTES,
      "utf8",
    );
  } else if (kind === "schema-version") {
    writeFileSync(
      join(composition.root, folder, `chg-${GH530_REF}-contract.yaml`),
      gh530ContractForm("change.contract.v2"),
      "utf8",
    );
  } else if (kind === "corrupt-yaml") {
    writeFileSync(
      join(composition.root, folder, `chg-${GH530_REF}-contract.yaml`),
      'schemaVersion: "change.contract.v1"\nchangeRef: [unclosed\n',
      "utf8",
    );
  } else {
    writeFileSync(
      join(composition.root, folder, `chg-${GH530_REF}-pm-notes.yaml`),
      EARLIER_NOTES,
      "utf8",
    );
  }
  git(composition.root, ["add", "-A"]);
  git(composition.root, ["commit", "-m", `docs(${GH530_REF}): seed the ${kind} fixture`]);
  return folder;
};

const nonEventFolderBytes = (root: string, folder: string): Record<string, string> => {
  const bytes: Record<string, string> = {};
  const names = readdirSync(join(root, folder), { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name !== "events.jsonl")
    .map((entry) => entry.name)
    .sort();
  for (const name of names) {
    bytes[name] = readFileSync(join(root, folder, name), "utf8");
  }
  return bytes;
};

const runHuman = async (
  composition: Composition,
  argv: readonly string[],
): Promise<{ readonly exitCode: number; readonly stdout: string; readonly stderr: string }> => {
  const stdout = bufferSink();
  const stderr = bufferSink();
  const exitCode = await runCli(
    [...argv],
    { stdout, stderr },
    {
      brand: composition.brand,
      clock: { now: () => 1 },
      newRunId: () => "run-contract-composition",
      secrets: [],
      program: composition.program,
    },
  );
  return { exitCode, stdout: stdout.value, stderr: stderr.value };
};

const errorOfEnvelope = (envelope: Record<string, unknown> | undefined): GH530Error =>
  (envelope?.error ?? {}) as GH530Error;

const summaryLineOf = (stderr: string): string | undefined =>
  stderr.split("\n").find((line) => line.startsWith("summary: "));

const failureTextOf = (error: GH530Error, envelope: Record<string, unknown>): string =>
  `${String(error.summary ?? "")}\n${JSON.stringify(envelope.detail ?? {})}`;

const tableHintOf = (code: string): string =>
  (ERROR_TABLE as readonly ErrorTableEntry[]).find((entry) => entry.code === code)
    ?.remediationHint ?? "";

const assertGuidanceSurface = async (
  composition: Composition,
  surface: GH530Surface,
  guidance: string,
  expectedCode: string,
): Promise<{
  readonly error: GH530Error;
  readonly envelope: Record<string, unknown>;
  readonly stderr: string;
}> => {
  const json = await run(composition, surface.argv);
  expect(json.exitCode, `${surface.name} --json exit`).toBe(1);
  const envelope = json.envelope ?? {};
  const error = errorOfEnvelope(json.envelope);
  expect(error.code, surface.name).toBe(expectedCode);
  expect(error.category, surface.name).toBe("user");
  expect(error.retryable, surface.name).toBe(false);
  expect(error.consequence, surface.name).toBe("not_landed");
  expect(error.remediationHint, surface.name).toBe(guidance);
  const summary = String(error.summary ?? "");
  expect(summary, surface.name).toContain(guidance);
  expect(summary.indexOf(guidance), surface.name).toBeGreaterThan(0);

  const human = await runHuman(composition, surface.argv);
  expect(human.exitCode, `${surface.name} human exit`).toBe(1);
  expect(human.stderr, surface.name).toContain(`example-product: ${expectedCode}`);
  const summaryLine = summaryLineOf(human.stderr);
  expect(summaryLine, surface.name).toBeDefined();
  expect(summaryLine ?? "", surface.name).toContain(guidance);
  expect((summaryLine ?? "").indexOf(guidance), surface.name).toBeGreaterThan(0);
  return { error, envelope, stderr: human.stderr };
};

describe("GH-530 the five read surfaces carry recovery guidance for legacy, schema and corrupt folders", () => {
  test("GH-530 legacy-folder matrix returns change.file.legacy with the shared guidance naming the folder and leaves legacy artifacts unchanged", async () => {
    const composition = await buildComposition();
    const folder = seedGH530Folder(composition, "legacy");
    const guidance = GH530_GUIDANCE(folder);
    const contractPath = join(composition.root, folder, `chg-${GH530_REF}-contract.yaml`);
    const before = nonEventFolderBytes(composition.root, folder);

    for (const surface of gh530Surfaces(GH530_REF)) {
      await assertGuidanceSurface(composition, surface, guidance, "change.file.legacy");
      expect(existsSync(contractPath), surface.name).toBe(false);
    }

    expect(nonEventFolderBytes(composition.root, folder)).toEqual(before);
    expect(existsSync(contractPath)).toBe(false);
  }, 30_000);

  test("GH-530 incompatible schemaVersion matrix returns change.schema.invalid naming schemaVersion with the shared guidance and leaves contract bytes unchanged", async () => {
    const composition = await buildComposition();
    const folder = seedGH530Folder(composition, "schema-version");
    const guidance = GH530_GUIDANCE(folder);
    const before = nonEventFolderBytes(composition.root, folder);

    for (const surface of gh530Surfaces(GH530_REF)) {
      const { error, envelope } = await assertGuidanceSurface(
        composition,
        surface,
        guidance,
        "change.schema.invalid",
      );
      expect(failureTextOf(error, envelope), surface.name).toContain("schemaVersion");
    }

    expect(nonEventFolderBytes(composition.root, folder)).toEqual(before);
  }, 30_000);

  test("GH-530 corrupt contract YAML matrix returns change.schema.invalid at the document or parse field with the shared guidance and leaves contract bytes unchanged", async () => {
    const composition = await buildComposition();
    const folder = seedGH530Folder(composition, "corrupt-yaml");
    const guidance = GH530_GUIDANCE(folder);
    const before = nonEventFolderBytes(composition.root, folder);

    for (const surface of gh530Surfaces(GH530_REF)) {
      const { error, envelope, stderr } = await assertGuidanceSurface(
        composition,
        surface,
        guidance,
        "change.schema.invalid",
      );
      expect(failureTextOf(error, envelope), surface.name).toMatch(/document|parse/u);
      expect(stderr, surface.name).toMatch(/document|parse/u);
    }

    expect(nonEventFolderBytes(composition.root, folder)).toEqual(before);
  }, 30_000);

  test("GH-530 non-legacy missing contracts keep their existing codes and messages and the read surfaces write no artifact byte", async () => {
    const composition = await buildComposition();
    const folder = seedGH530Folder(composition, "missing-contract");
    const guidance = GH530_GUIDANCE(folder);
    const contractPath = join(composition.root, folder, `chg-${GH530_REF}-contract.yaml`);
    const before = nonEventFolderBytes(composition.root, folder);
    const expectedCodes: Readonly<Record<string, string>> = {
      "contract show": "change.schema.invalid",
      "workflow status": "change.schema.invalid",
      "brief change": "change.schema.invalid",
      "lint change": "lint.target.missing",
      preflight: "change.ref.unresolved",
    };

    for (const surface of gh530Surfaces(GH530_REF)) {
      const expectedCode = expectedCodes[surface.name] ?? "";
      const json = await run(composition, surface.argv);
      expect(json.exitCode, `${surface.name} --json exit`).toBe(1);
      const error = errorOfEnvelope(json.envelope);
      expect(error.code, surface.name).toBe(expectedCode);
      const summary = String(error.summary ?? "");
      expect(summary, surface.name).not.toContain("Read the existing artifacts in");
      if (expectedCode === "change.schema.invalid") {
        expect(summary, surface.name).toContain("no contract is stored");
      } else {
        expect(summary, surface.name).toContain("holds no chg-<ref>-contract.yaml");
      }
      expect(error.remediationHint, surface.name).toBe(tableHintOf(expectedCode));
      expect(error.remediationHint, surface.name).not.toBe(guidance);

      const human = await runHuman(composition, surface.argv);
      expect(human.exitCode, `${surface.name} human exit`).toBe(1);
      expect(human.stderr, surface.name).toContain(`example-product: ${expectedCode}`);
      expect(human.stderr, surface.name).not.toContain("Read the existing artifacts in");
      const summaryLine = summaryLineOf(human.stderr);
      expect(summaryLine, surface.name).toBeDefined();
      expect(summaryLine ?? "", surface.name).not.toContain(guidance);
    }

    expect(nonEventFolderBytes(composition.root, folder)).toEqual(before);
    expect(existsSync(contractPath)).toBe(false);
  }, 30_000);
});

// ---------------------------------------------------------------------------
// GH-543: production step done recorded-outcome admission, telemetry, bounded
// fence wait, latency protocol and hook/signing bypass.
// ---------------------------------------------------------------------------

const GH543_REF = "GH-943";
const GH543_FOLDER = `doc/changes/2026-12/2026-12-16--${GH543_REF}--step-done-probe`;
const GH543_STEPS = Array.from(
  { length: 10 },
  (_, index) => `PH-01-S${String(index + 1).padStart(2, "0")}`,
);
const GH543_TELEMETRY_SCHEMA_ID = COMMAND_TELEMETRY_SCHEMA_ID;
const GH543_EXPECTED_BOUNDS = {
  ...STEP_DONE_PART_BOUNDS_MS,
  totalMs: STEP_DONE_TOTAL_BOUND_MS,
} as const;
const GH543_PREFLIGHT_CHECK_IDS = [
  "citations",
  "versions",
  "commands",
  "literals",
  "gates",
  "obligations",
  "typed-block",
] as const;

const GH543_CONFIG = [
  "commandPolicy:",
  "  allow:",
  "    - [bun, run, scripts/checks/marker.ts]",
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

const GH543_CI = [
  "jobs:",
  "  check:",
  "    name: pnpm check",
  "    runs-on: ubuntu-latest",
  "    steps:",
  "      - run: git diff --check",
  "      - run: pnpm check",
  "",
].join("\n");

const gh543Contract = (stepIds: readonly string[]): string =>
  [
    'schemaVersion: "change.contract.v1"',
    `changeRef: "${GH543_REF}"`,
    "revision: 1",
    'generatedBy: "contract set@0.1.0"',
    'title: "the step done production probe"',
    "milestone: none",
    'kind: "fix"',
    "goal:",
    '  statement: "the probe exercises step done admission, fence wait and telemetry"',
    "  docs: none",
    "  scope:",
    '    in: ["the probe"]',
    "    interfaces: []",
    "  nonGoals: []",
    "criteria:",
    '  - {id: "AC-01", type: "example", statement: "the probe runs"}',
    "facts: []",
    "decisions: { taken: [], openQuestions: [] }",
    "proofs:",
    "  obligations:",
    '    - {id: "PROOF-01", criterion: "AC-01", establishes: "the probe runs",',
    '       observable: "the step done result", predicate: "it exits zero", method: "test",',
    '       notProven: "an unrun probe", test: "TC-01", expectedOnBase: "red",',
    "       requiredForMerge: true}",
    "  tests:",
    `    - {id: "TC-01", path: "tests/structure/contract-production-composition.test.ts", case: "the probe runs"}`,
    "work:",
    "  phases:",
    '    - id: "PH-01"',
    '      title: "Probe"',
    '      goal: "One phase."',
    '      criteria: ["AC-01"]',
    '      paths: ["scripts/checks/marker.ts"]',
    "      steps:",
    ...stepIds.map(
      (id) => `        - {id: "${id}", action: "Run the probe.", verify: [{gate: "pnpm check"}]}`,
    ),
    '      verify: [{argv: ["bun", "run", "scripts/checks/marker.ts"], cwd: ".", origin: "author"}]',
    "      dependsOn: []",
    "      handover: {required: false, nextInputs: []}",
    "flags: {active: [], removed: [], risks: []}",
    "",
  ].join("\n");

const GH543_PM_NOTES = [
  `change_id: ${GH543_REF}`,
  'title: "the step done production probe"',
  "notes:",
  '  - text: "step done production probe fixture"',
  "    type: info",
  '    date: "2026-12-16"',
  "",
].join("\n");

const gh543EventLine = (
  sequence: number,
  kind: string,
  writer: string,
  payload: Readonly<Record<string, unknown>>,
): string =>
  `${JSON.stringify({
    schemaId: "delivery.capsule.event.v3",
    sequence,
    eventKey: `seed-${String(sequence)}`,
    workItemRef: GH543_REF,
    runId: "seed",
    kind,
    writer,
    occurredAt: "2026-12-16T10:00:00.000Z",
    payload,
  })}\n`;

const gh543GreenGatePayload = (): Record<string, unknown> => ({
  gateSet: "change.preflight.v1",
  headSha: "0".repeat(40),
  gates: GH543_PREFLIGHT_CHECK_IDS.map((gateId) => ({
    gateId,
    verdict: "pass",
    reason: "clean",
  })),
});

const gh543RedGatePayload = (
  gateId = "commands",
  reason = "cited-command-exited-non-zero",
): Record<string, unknown> => ({
  gateSet: "change.preflight.v1",
  headSha: "0".repeat(40),
  gates: GH543_PREFLIGHT_CHECK_IDS.map((entry) =>
    entry === gateId
      ? { gateId: entry, verdict: "miss", reason }
      : { gateId: entry, verdict: "pass", reason: "clean" },
  ),
});

const gh543SeededEvents = (
  recorded: "green" | "red" | "absent",
  seedDoneStep = false,
  lintPathOnly = false,
): string => {
  const lines = [
    gh543EventLine(1, "capsule.opened", "contract", {
      contractVersion: "delivery.capsule.v1",
      workItemRef: GH543_REF,
    }),
  ];
  if (recorded === "green") {
    lines.push(gh543EventLine(2, "gate.outcome", "verify", gh543GreenGatePayload()));
  }
  if (recorded === "red") {
    lines.push(gh543EventLine(2, "gate.outcome", "verify", gh543RedGatePayload()));
  }
  if (seedDoneStep) {
    lines.push(
      gh543EventLine(3, "step.done", "step", {
        step: GH543_STEPS[0],
        phase: "PH-01",
        role: "coder",
      }),
    );
  }
  if (lintPathOnly) {
    lines.push(
      gh543EventLine(lines.length + 1, "gate.outcome", "verify", {
        gateSet: "change.lint.v1",
        headSha: "0".repeat(40),
        gates: [
          { gateId: "paths", verdict: "fail", reason: "change.paths.unmodified" },
          { gateId: "commands", verdict: "skipped", reason: "change.paths.unmodified" },
        ],
      }),
    );
  }
  return lines.join("");
};

const GH543_SLOW_MARKER_SCRIPT = [
  'import { writeFileSync } from "node:fs";',
  'writeFileSync("slow-cited.marker", "the cited command executed\\n");',
  "Bun.sleepSync(3000);",
  "",
].join("\n");

type GH543Scratch = Composition & {
  readonly base: string;
  readonly stateRoot: string;
  readonly environment: Readonly<Record<string, string>>;
  readonly markerPath: string;
  readonly eventsPath: string;
  readonly folder: string;
  readonly branch: string;
};

type GH543ScratchOptions = {
  readonly recorded: "green" | "red" | "absent";
  readonly stepIds?: readonly string[];
  /** The step verb the composed invocation fact names (default `done`). */
  readonly stepVerb?: string;
  /** The resolved fence-wait invocation fact override (absent uses default 8000). */
  readonly fenceWaitMs?: number;
  /** Seed PH-01-S01 as already done so `step reopen` has a step to reopen. */
  readonly seedDoneStep?: boolean;
  /** Seed a path-only red change.lint.v1 outcome at a stale head. */
  readonly lintPathOnly?: boolean;
  readonly prepare?: (context: {
    readonly base: string;
    readonly root: string;
    readonly home: string;
    readonly markersDir: string;
  }) => void;
  /** The host state root shared with other scratch checkouts (GH-543 RFIND-17). */
  readonly sharedHostRoot?: string;
  /** Another checkout's project identity marker, copied to share one project root. */
  readonly sharedIdentityMarker?: string;
  /** Seed the resolved project state root before the composed program opens it. */
  readonly seedState?: (stateRoot: string) => void;
};

const createGH543Scratch = async (options: GH543ScratchOptions): Promise<GH543Scratch> => {
  process.env.GIT_CONFIG_GLOBAL = "/dev/null";
  process.env.GIT_CONFIG_SYSTEM = "/dev/null";
  process.env.GIT_AUTHOR_NAME = "GH-543 fixture";
  process.env.GIT_AUTHOR_EMAIL = "fixture@example.invalid";
  process.env.GIT_COMMITTER_NAME = "GH-543 fixture";
  process.env.GIT_COMMITTER_EMAIL = "fixture@example.invalid";
  mkdirSync(join(process.cwd(), "tmp", "tmpdir"), { recursive: true });
  const base = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh543-step-prod-"));
  extraRoots.push(base);
  const repo = createRepository(base, "checkout");
  git(repo, ["branch", "-m", "main-tools"]);

  mkdirSync(join(repo, ".jaiship"), { recursive: true });
  writeFileSync(join(repo, ".jaiship/config.yaml"), GH543_CONFIG, "utf8");
  mkdirSync(join(repo, ".github/workflows"), { recursive: true });
  writeFileSync(join(repo, ".github/workflows/ci.yml"), GH543_CI, "utf8");
  writeFileSync(
    join(repo, "package.json"),
    JSON.stringify({ name: "gh543-step-prod-fixture", private: true }),
    "utf8",
  );
  mkdirSync(join(repo, "doc/planning/concepts"), { recursive: true });
  copyFileSync(
    join(process.cwd(), "doc/planning/concepts/id-prefix-register.yaml"),
    join(repo, "doc/planning/concepts/id-prefix-register.yaml"),
  );
  mkdirSync(join(repo, "scripts/checks"), { recursive: true });
  writeFileSync(join(repo, "scripts/checks/marker.ts"), GH543_SLOW_MARKER_SCRIPT, "utf8");
  const stepIds = options.stepIds ?? GH543_STEPS;
  mkdirSync(join(repo, GH543_FOLDER), { recursive: true });
  writeFileSync(
    join(repo, GH543_FOLDER, `chg-${GH543_REF}-contract.yaml`),
    gh543Contract(stepIds),
    "utf8",
  );
  writeFileSync(join(repo, GH543_FOLDER, `chg-${GH543_REF}-pm-notes.yaml`), GH543_PM_NOTES, "utf8");
  writeFileSync(
    join(repo, GH543_FOLDER, "events.jsonl"),
    gh543SeededEvents(
      options.recorded,
      options.seedDoneStep === true,
      options.lintPathOnly === true,
    ),
    "utf8",
  );
  git(repo, ["add", "-A"]);
  git(repo, ["commit", "-m", "chore: seed the step done production probe"]);
  const branch = `feat/${GH543_REF}/step-done-probe`;
  git(repo, ["checkout", "-B", branch]);

  const home = join(base, "home");
  mkdirSync(home, { recursive: true });
  const markersDir = join(base, "markers");
  mkdirSync(markersDir, { recursive: true });
  options.prepare?.({ base, root: repo, home, markersDir });
  if (options.sharedIdentityMarker !== undefined) {
    copyFileSync(options.sharedIdentityMarker, join(repo, ".git", "project-identity.json"));
  }

  const environment: Record<string, string> = {
    HOME: home,
    PATH: process.env.PATH ?? "/usr/bin:/bin",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_SYSTEM: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0",
    GIT_AUTHOR_NAME: "GH-543 fixture",
    GIT_AUTHOR_EMAIL: "fixture@example.invalid",
    GIT_COMMITTER_NAME: "GH-543 fixture",
    GIT_COMMITTER_EMAIL: "fixture@example.invalid",
    ...(options.sharedHostRoot === undefined
      ? {}
      : { [`${SYNTHETIC_BRAND.environmentPrefix}STATE_DIR`]: options.sharedHostRoot }),
  };
  const brand = SYNTHETIC_BRAND;
  const stateRoot = productionStateRoot({
    environment,
    cwd: repo,
    homeDirectory: home,
    brand,
  });
  options.seedState?.(stateRoot);
  const program = await createProductionComposer({
    harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
    environment,
    cwd: repo,
    homeDirectory: home,
    workingName: brand.binaryName,
    processId: 4242,
    signalHost: { once: () => undefined, removeListener: () => undefined },
  })(brand, {
    command: "step",
    groupScoped: false,
    stepVerb: options.stepVerb ?? "done",
    ...(options.fenceWaitMs === undefined ? {} : { fenceWaitMs: options.fenceWaitMs }),
  });
  return {
    base,
    root: repo,
    home,
    stateRoot,
    environment,
    branch,
    markerPath: join(repo, "slow-cited.marker"),
    eventsPath: join(repo, GH543_FOLDER, "events.jsonl"),
    folder: GH543_FOLDER,
    program: program as CommandProgram,
    brand,
  };
};

const gh543BreachKeysOf = (record: Record<string, unknown>): readonly string[] => {
  const parts = record.parts as Record<string, unknown> | undefined;
  const bounds = record.bounds as Record<string, unknown> | undefined;
  if (parts === undefined || bounds === undefined) return [];
  const expected: string[] = [];
  for (const key of COMMAND_TELEMETRY_PARTS) {
    const value = parts[key];
    const bound = bounds[key];
    if (typeof value === "number" && typeof bound === "number" && value > bound) {
      expected.push(key);
    }
  }
  if (
    typeof record.totalMs === "number" &&
    typeof bounds.totalMs === "number" &&
    record.totalMs > bounds.totalMs
  ) {
    expected.push("totalMs");
  }
  return expected;
};

const assertGH543Telemetry = (
  telemetry: Record<string, unknown>,
  step: string,
  options: { readonly expectRecorded: boolean; readonly expectEmptyBreaches?: boolean },
): void => {
  expect(telemetry.schemaId).toBe(GH543_TELEMETRY_SCHEMA_ID);
  expect(telemetry.changeRef).toBe(GH543_REF);
  expect(telemetry.step).toBe(step);
  expect(telemetry.phase).toBe("PH-01");
  expect(typeof telemetry.command).toBe("string");
  expect(String(telemetry.command).length).toBeGreaterThan(0);
  expect(typeof telemetry.recordedAt).toBe("string");
  if (options.expectRecorded) expect(telemetry.recorded).toBe(true);

  const parts = telemetry.parts as Record<string, unknown>;
  expect(Object.keys(parts).sort()).toEqual([...COMMAND_TELEMETRY_PARTS].sort());
  let sum = 0;
  for (const part of COMMAND_TELEMETRY_PARTS) {
    const value = parts[part];
    expect(Number.isInteger(value)).toBe(true);
    expect(typeof value === "number" ? value : -1).toBeGreaterThanOrEqual(0);
    if (typeof value === "number") sum += value;
  }
  expect(telemetry.totalMs).toBe(sum);
  expect(telemetry.bounds).toEqual(GH543_EXPECTED_BOUNDS);
  expect(Array.isArray(telemetry.breaches)).toBe(true);
  const breaches = telemetry.breaches as readonly string[];
  expect([...breaches].sort()).toEqual([...gh543BreachKeysOf(telemetry)].sort());
  if (options.expectEmptyBreaches === true) expect(breaches).toEqual([]);
};

const gh543LedgerFiles = (root: string): Map<string, string> => {
  const found = new Map<string, string>();
  if (!existsSync(root)) return found;
  const walk = (directory: string): void => {
    for (const name of readdirSync(directory).sort()) {
      const path = join(directory, name);
      const stat = statSync(path);
      if (stat.isDirectory()) {
        walk(path);
        continue;
      }
      if (/^ledger\..*\.jsonl$/u.test(name)) {
        found.set(path, readFileSync(path, "utf8"));
      }
    }
  };
  walk(root);
  return found;
};

const gh543RefusalText = (outcome: {
  readonly exitCode: number;
  readonly envelope?: Record<string, unknown>;
}): string =>
  `${JSON.stringify(outcome.envelope?.error ?? {})}\n${JSON.stringify(outcome.envelope ?? {})}`;

const gh543Head = (scratch: GH543Scratch): string =>
  git(scratch.root, ["rev-parse", "HEAD"]).trim();
const gh543Commits = (scratch: GH543Scratch): number =>
  Number(git(scratch.root, ["rev-list", "--count", "HEAD"]).trim());

const shellQuoted = (value: string): string => `'${value.replaceAll("'", "'\\''")}'`;

const nearestRank = (sorted: readonly number[], percentile: number): number => {
  const rank = Math.max(1, Math.ceil((percentile / 100) * sorted.length));
  return sorted[rank - 1] as number;
};

const GH543_MATURE_RECORD_COUNT = 90_000;

/**
 * Seed a mature group ledger at the split host shape (GH-543 RFIND-17): 90,000
 * valid records directly on disk plus an existing change shard directory, so
 * the group store is not in legacy mode and every commit-effect close reads the
 * mature root instead of an empty scratch ledger.
 */
const seedGH543MatureRoot = (
  stateRoot: string,
  recordCount = GH543_MATURE_RECORD_COUNT,
): number => {
  mkdirSync(stateRoot, { recursive: true, mode: 0o700 });
  mkdirSync(join(stateRoot, "changes", "GH-999"), { recursive: true, mode: 0o700 });
  const payload = { probe: "gh543-mature-group-ledger" };
  const checksum = independentChecksum(payload);
  const lines: string[] = [];
  for (let sequence = 1; sequence <= recordCount; sequence += 1) {
    lines.push(
      JSON.stringify({
        schemaVersion: STATE_SCHEMA_VERSION,
        kind: "park",
        key: `probe:${String(sequence)}`,
        sequence,
        checksum,
        payload,
      }),
    );
  }
  const text = `${lines.join("\n")}\n`;
  writeFileSync(join(stateRoot, "ledger.default.jsonl"), text, { mode: 0o600 });
  return Buffer.byteLength(text, "utf8");
};

describe("GH-543 production step done recorded-outcome admission and telemetry (TC-01, TC-02)", () => {
  test("a recorded green change.preflight.v1 outcome admits without executing the slow cited marker command and returns eight-part telemetry with bounds and breaches", async () => {
    const scratch = await createGH543Scratch({ recorded: "green" });
    const eventsBefore = readFileSync(scratch.eventsPath, "utf8");
    const headBefore = gh543Head(scratch);
    const commitsBefore = gh543Commits(scratch);

    const outcome = await run(scratch, [
      "step",
      "done",
      GH543_REF,
      GH543_STEPS[0] as string,
      "--role",
      "coder",
    ]);

    expect(
      outcome.exitCode,
      `green step done failed: ${JSON.stringify(outcome.envelope?.error ?? outcome.envelope)}`,
    ).toBe(0);
    // The slow cited command never ran: its marker stays absent.
    expect(existsSync(scratch.markerPath)).toBe(false);
    expect(existsSync(join(scratch.root, "scripts/checks/marker.ts"))).toBe(true);

    const eventsAfter = readFileSync(scratch.eventsPath, "utf8")
      .split("\n")
      .filter((line) => line.length > 0)
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(eventsAfter.length).toBeGreaterThan(2);
    expect(eventsAfter.at(-1)?.kind).toBe("step.done");
    expect(eventsAfter.at(-1)?.writer).toBe("step");
    expect((eventsAfter.at(-1)?.payload as Record<string, unknown>)?.step).toBe(
      GH543_STEPS[0] as string,
    );
    expect(readFileSync(scratch.eventsPath, "utf8")).not.toBe(eventsBefore);
    expect(gh543Head(scratch)).not.toBe(headBefore);
    expect(gh543Commits(scratch)).toBe(commitsBefore + 1);

    const telemetry = dataOf(outcome).telemetry as Record<string, unknown>;
    expect(telemetry).toBeDefined();
    assertGH543Telemetry(telemetry, GH543_STEPS[0] as string, {
      expectRecorded: true,
      expectEmptyBreaches: true,
    });

    const persisted = join(
      scratch.stateRoot,
      "command-telemetry",
      GH543_REF,
      "command-telemetry.jsonl",
    );
    expect(existsSync(persisted)).toBe(true);
    const lines = readFileSync(persisted, "utf8")
      .split("\n")
      .filter((line) => line.length > 0);
    expect(lines).toHaveLength(1);
    const record = JSON.parse(lines[0] as string) as Record<string, unknown>;
    assertGH543Telemetry(record, GH543_STEPS[0] as string, {
      expectRecorded: false,
      expectEmptyBreaches: true,
    });
  }, 60_000);

  test("a recorded red outcome refuses naming the gate id, reason, deterministic RFIND- and next command with no event, commit or cited command; absent names preflight with no event or commit", async () => {
    const red = await createGH543Scratch({ recorded: "red" });
    const redEventsBefore = readFileSync(red.eventsPath, "utf8");
    const redHeadBefore = gh543Head(red);
    const redCommitsBefore = gh543Commits(red);

    const firstRefusal = await run(red, [
      "step",
      "done",
      GH543_REF,
      GH543_STEPS[0] as string,
      "--role",
      "coder",
    ]);
    expect(firstRefusal.exitCode).toBe(1);
    const error = firstRefusal.envelope?.error as
      | { readonly code?: unknown; readonly summary?: unknown }
      | undefined;
    expect(String(error?.code)).toStartWith("change.");
    const text = gh543RefusalText(firstRefusal);
    expect(text).toContain("commands");
    expect(text).toContain("cited-command-exited-non-zero");
    const finding = /RFIND-[0-9A-Za-z-]+/u.exec(text)?.[0];
    expect(finding).toBeDefined();
    expect(text).toContain(`jaiship preflight ${GH543_REF}`);
    expect(existsSync(red.markerPath)).toBe(false);
    expect(readFileSync(red.eventsPath, "utf8")).toBe(redEventsBefore);
    expect(gh543Head(red)).toBe(redHeadBefore);
    expect(gh543Commits(red)).toBe(redCommitsBefore);

    const secondRefusal = await run(red, [
      "step",
      "done",
      GH543_REF,
      GH543_STEPS[0] as string,
      "--role",
      "coder",
    ]);
    expect(secondRefusal.exitCode).toBe(1);
    expect(/RFIND-[0-9A-Za-z-]+/u.exec(gh543RefusalText(secondRefusal))?.[0]).toBe(finding);
    expect(readFileSync(red.eventsPath, "utf8")).toBe(redEventsBefore);
    expect(gh543Head(red)).toBe(redHeadBefore);

    const absent = await createGH543Scratch({ recorded: "absent" });
    const absentEventsBefore = readFileSync(absent.eventsPath, "utf8");
    const absentHeadBefore = gh543Head(absent);
    const absentCommitsBefore = gh543Commits(absent);
    const absentOutcome = await run(absent, [
      "step",
      "done",
      GH543_REF,
      GH543_STEPS[0] as string,
      "--role",
      "coder",
    ]);
    expect(absentOutcome.exitCode).toBe(1);
    const absentError = absentOutcome.envelope?.error as
      | { readonly code?: unknown; readonly summary?: unknown }
      | undefined;
    expect(String(absentError?.code)).toBe("change.ref.unresolved");
    expect(gh543RefusalText(absentOutcome)).toContain(`jaiship preflight ${GH543_REF}`);
    expect(existsSync(absent.markerPath)).toBe(false);
    expect(readFileSync(absent.eventsPath, "utf8")).toBe(absentEventsBefore);
    expect(gh543Head(absent)).toBe(absentHeadBefore);
    expect(gh543Commits(absent)).toBe(absentCommitsBefore);
  }, 60_000);
});

describe("GH-543 same-HEAD preflight verdicts drive recorded-outcome admission (RFIND-31)", () => {
  test("a later red verdict at the same HEAD is recorded and refuses step done, and a later green verdict records and admits without a commit moving HEAD", async () => {
    const composition = await buildComposition();
    mkdirSync(join(composition.root, "tmp", "forms"), { recursive: true });
    const formPath = join(composition.root, "tmp/forms/form.yaml");
    writeFileSync(formPath, CONTRACT_FORM, "utf8");
    const written = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      formPath,
      "--role",
      "contract-author",
    ]);
    expect(written.exitCode, JSON.stringify(written.envelope)).toBe(0);
    const eventsPath = join(composition.root, FOLDER, "events.jsonl");
    const gateEvents = (): readonly Record<string, unknown>[] =>
      readFileSync(eventsPath, "utf8")
        .split("\n")
        .filter((line) => line.length > 0)
        .map((line) => JSON.parse(line) as Record<string, unknown>)
        .filter((entry) => entry.kind === "gate.outcome");
    const head = git(composition.root, ["rev-parse", "HEAD"]).trim();

    const green = await run(composition, ["preflight", REF]);
    expect(green.exitCode, JSON.stringify(green.envelope)).toBe(0);
    expect(
      (dataOf(green).gateOutcome as { readonly appended?: boolean } | undefined)?.appended,
    ).toBe(true);
    expect(gateEvents()).toHaveLength(1);
    expect(((gateEvents()[0]?.payload ?? {}) as { readonly headSha?: unknown }).headSha).toBe(head);

    // Break the cited anchor in the working tree without committing: HEAD stays.
    const configPath = join(composition.root, ".jaiship/config.yaml");
    const configBytes = readFileSync(configPath, "utf8");
    writeFileSync(configPath, "commandPolicy:\n  allow:\n    - [git, diff]\n", "utf8");
    const red = await run(composition, ["preflight", REF]);
    expect(red.exitCode).toBe(1);
    const redDetail = red.envelope?.detail as
      | { readonly gateOutcome?: { readonly appended?: boolean } }
      | undefined;
    expect(redDetail?.gateOutcome?.appended).toBe(true);
    const afterRed = gateEvents();
    expect(afterRed).toHaveLength(2);
    expect(afterRed[1]?.eventKey).not.toBe(afterRed[0]?.eventKey);
    expect(((afterRed[1]?.payload ?? {}) as { readonly headSha?: unknown }).headSha).toBe(head);
    expect(git(composition.root, ["rev-parse", "HEAD"]).trim()).toBe(head);

    const eventsBeforeRefusal = readFileSync(eventsPath, "utf8");
    const refused = await run(composition, ["step", "done", REF, "PH-01-S01", "--role", "coder"]);
    expect(refused.exitCode).toBe(1);
    expect((refused.envelope?.error as { readonly code?: unknown } | undefined)?.code).toBe(
      "change.ref.unresolved",
    );
    expect(JSON.stringify(refused.envelope)).toContain(`jaiship preflight ${REF}`);
    expect(readFileSync(eventsPath, "utf8")).toBe(eventsBeforeRefusal);
    expect(git(composition.root, ["rev-parse", "HEAD"]).trim()).toBe(head);

    // Restore the working tree without committing: the green re-run is a new
    // event at the same HEAD and becomes the latest admission outcome.
    writeFileSync(configPath, configBytes, "utf8");
    const greenAgain = await run(composition, ["preflight", REF]);
    expect(greenAgain.exitCode, JSON.stringify(greenAgain.envelope)).toBe(0);
    expect(
      (dataOf(greenAgain).gateOutcome as { readonly appended?: boolean } | undefined)?.appended,
    ).toBe(true);
    const afterGreenAgain = gateEvents();
    expect(afterGreenAgain).toHaveLength(3);
    expect(((afterGreenAgain[2]?.payload ?? {}) as { readonly headSha?: unknown }).headSha).toBe(
      head,
    );
    expect(git(composition.root, ["rev-parse", "HEAD"]).trim()).toBe(head);

    const landed = await run(composition, ["step", "done", REF, "PH-01-S01", "--role", "coder"]);
    expect(
      landed.exitCode,
      `step done failed: ${JSON.stringify(landed.envelope?.error ?? landed.envelope)}`,
    ).toBe(0);
    expect(git(composition.root, ["rev-parse", "HEAD"]).trim()).not.toBe(head);
  }, 120_000);
});

describe("GH-543 production step done bounded fence wait (TC-11)", () => {
  test("a held state shard fence refuses state.lock.busy within 2500 ms per acquisition and stateWriteMs 6000 ms with no partial state or commit", async () => {
    expect(STEP_DONE_FENCE_WAIT_MS).toBe(2500);
    expect(STEP_DONE_PART_BOUNDS_MS.stateWriteMs).toBe(6000);
    const scratch = await createGH543Scratch({ recorded: "green" });
    const shardDirectory = join(scratch.stateRoot, "changes", GH543_REF);
    mkdirSync(scratch.stateRoot, { recursive: true, mode: 0o700 });
    mkdirSync(shardDirectory, { recursive: true, mode: 0o700 });
    const fenceContent = `${JSON.stringify({
      namespace: "cli",
      token: "holder",
      acquiredAtMs: Date.now(),
    })}\n`;
    const rootFencePath = join(scratch.stateRoot, "fence.default.lock");
    const shardFencePath = join(shardDirectory, "fence.default.lock");
    writeFileSync(rootFencePath, fenceContent, { mode: 0o600 });
    writeFileSync(shardFencePath, fenceContent, { mode: 0o600 });

    const ledgersBefore = gh543LedgerFiles(scratch.stateRoot);
    const eventsBefore = readFileSync(scratch.eventsPath, "utf8");
    const headBefore = gh543Head(scratch);
    const commitsBefore = gh543Commits(scratch);

    const startedAt = Date.now();
    const outcome = await run(scratch, [
      "step",
      "done",
      GH543_REF,
      GH543_STEPS[0] as string,
      "--role",
      "coder",
    ]);
    const elapsedMs = Date.now() - startedAt;

    expect(outcome.exitCode, `held fence outcome: ${JSON.stringify(outcome.envelope ?? {})}`).toBe(
      2,
    );
    const error = outcome.envelope?.error as
      | {
          readonly code?: unknown;
          readonly summary?: unknown;
          readonly bound?: unknown;
          readonly attempts?: unknown;
          readonly elapsedMs?: unknown;
        }
      | undefined;
    expect(String(error?.code)).toBe("state.lock.busy");
    const text = gh543RefusalText(outcome);
    expect(text).toContain("2500");
    expect(text).toMatch(/bound|wait/iu);
    // RFIND-32: the structured refusal carries the effective 2500 ms clamp and
    // the achieved attempt/elapsed facts, not the 8000 ms invocation default.
    expect(error?.bound).toBe(2500);
    expect(typeof error?.attempts).toBe("number");
    expect(Number(error?.attempts)).toBeGreaterThanOrEqual(1);
    expect(typeof error?.elapsedMs).toBe("number");
    expect(Number(error?.elapsedMs)).toBeGreaterThanOrEqual(0);
    expect(Number(error?.elapsedMs)).toBeLessThanOrEqual(6000);
    expect(elapsedMs).toBeLessThan(6000);
    if (typeof error?.elapsedMs === "number") expect(error.elapsedMs).toBeLessThanOrEqual(6000);

    expect(readFileSync(rootFencePath, "utf8")).toBe(fenceContent);
    expect(readFileSync(shardFencePath, "utf8")).toBe(fenceContent);
    expect(gh543LedgerFiles(scratch.stateRoot)).toEqual(ledgersBefore);
    expect(readFileSync(scratch.eventsPath, "utf8")).toBe(eventsBefore);
    expect(gh543Head(scratch)).toBe(headBefore);
    expect(gh543Commits(scratch)).toBe(commitsBefore);
  }, 60_000);
});

describe("GH-543 fence-wait clamp is scoped to step done (RFIND-36)", () => {
  test("a held state fence refuses step reopen at its resolved 2600 ms bound, not the step done 2500 ms clamp", async () => {
    const scratch = await createGH543Scratch({
      recorded: "green",
      seedDoneStep: true,
      stepVerb: "reopen",
      fenceWaitMs: 2600,
    });
    const shardDirectory = join(scratch.stateRoot, "changes", GH543_REF);
    mkdirSync(scratch.stateRoot, { recursive: true, mode: 0o700 });
    mkdirSync(shardDirectory, { recursive: true, mode: 0o700 });
    const fenceContent = `${JSON.stringify({
      namespace: "cli",
      token: "holder",
      acquiredAtMs: Date.now(),
    })}\n`;
    writeFileSync(join(scratch.stateRoot, "fence.default.lock"), fenceContent, { mode: 0o600 });
    writeFileSync(join(shardDirectory, "fence.default.lock"), fenceContent, { mode: 0o600 });
    const eventsBefore = readFileSync(scratch.eventsPath, "utf8");
    const headBefore = gh543Head(scratch);

    const startedAt = Date.now();
    const outcome = await run(scratch, [
      "step",
      "reopen",
      GH543_REF,
      GH543_STEPS[0] as string,
      "--reason",
      "RFIND-36",
    ]);
    const elapsedMs = Date.now() - startedAt;
    expect(outcome.exitCode, `reopen outcome: ${JSON.stringify(outcome.envelope ?? {})}`).toBe(2);
    const error = outcome.envelope?.error as
      | {
          readonly code?: unknown;
          readonly bound?: unknown;
          readonly attempts?: unknown;
          readonly elapsedMs?: unknown;
        }
      | undefined;
    expect(String(error?.code)).toBe("state.lock.busy");
    expect(error?.bound).toBe(2600);
    expect(typeof error?.attempts).toBe("number");
    expect(Number(error?.attempts)).toBeGreaterThanOrEqual(1);
    expect(typeof error?.elapsedMs).toBe("number");
    expect(Number(error?.elapsedMs)).toBeGreaterThanOrEqual(2500);
    expect(elapsedMs).toBeGreaterThan(2500);
    expect(elapsedMs).toBeLessThan(6000);
    expect(readFileSync(scratch.eventsPath, "utf8")).toBe(eventsBefore);
    expect(gh543Head(scratch)).toBe(headBefore);
  }, 60_000);
});

describe("GH-616 step done fence wait lift (TC-01, TC-02)", () => {
  type GH616RunOutcome = {
    readonly exitCode: number;
    readonly stdout: string;
    readonly stderr: string;
    readonly envelope?: Record<string, unknown>;
  };

  const holdGH616Fences = (
    scratch: GH543Scratch,
  ): { readonly paths: readonly string[]; readonly content: string } => {
    const shardDirectory = join(scratch.stateRoot, "changes", GH543_REF);
    mkdirSync(scratch.stateRoot, { recursive: true, mode: 0o700 });
    mkdirSync(shardDirectory, { recursive: true, mode: 0o700 });
    const content = `${JSON.stringify({
      namespace: "cli",
      token: "holder",
      acquiredAtMs: Date.now(),
    })}\n`;
    const paths = [
      join(scratch.stateRoot, "fence.default.lock"),
      join(shardDirectory, "fence.default.lock"),
    ];
    for (const path of paths) writeFileSync(path, content, { mode: 0o600 });
    return { paths, content };
  };

  const runGH616Entrypoint = async (
    scratch: GH543Scratch,
    argv: readonly string[],
    extraEnvironment: Readonly<Record<string, string>> = {},
  ): Promise<GH616RunOutcome> => {
    const environment = { ...scratch.environment, ...extraEnvironment };
    const composer = createProductionComposer({
      harnessVersionProbe: async () => ({ status: "answered" as const, stdout: "opencode v2.3.2" }),
      environment,
      cwd: scratch.root,
      homeDirectory: scratch.home,
      workingName: scratch.brand.binaryName,
      processId: 4242,
      signalHost: { once: () => undefined, removeListener: () => undefined },
    });
    const stdout = bufferSink();
    const stderr = bufferSink();
    const exitCode = await runEntrypoint(argv, {
      streams: { stdout, stderr },
      environment,
      declaredWorkingName: scratch.brand.binaryName,
      configuredWorkingName: scratch.brand.binaryName,
      composeProgram: composer,
      clock: { now: () => 1 },
      newRunId: () => "run-gh616-entrypoint",
    });
    const text = stdout.value.trim();
    return {
      exitCode,
      stdout: stdout.value,
      stderr: stderr.value,
      ...(text.length === 0 ? {} : { envelope: JSON.parse(text) as Record<string, unknown> }),
    };
  };

  const startDelayedFenceReleaser = async (
    scratch: GH543Scratch,
    fencePaths: readonly string[],
  ): Promise<{ readonly exited: Promise<number>; readonly readyPath: string }> => {
    const readyPath = join(scratch.base, "gh616-releaser-ready");
    const script = [
      'import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";',
      "(async () => {",
      '  const events = process.env.GH616_EVENTS ?? "";',
      '  const fences = JSON.parse(process.env.GH616_FENCES ?? "[]");',
      '  const delay = Number(process.env.GH616_DELAY ?? "3200");',
      '  const before = existsSync(events) ? readFileSync(events, "utf8") : "";',
      '  writeFileSync(process.env.GH616_READY ?? "", "ready");',
      "  const deadline = Date.now() + 15000;",
      "  while (Date.now() < deadline) {",
      '    const current = existsSync(events) ? readFileSync(events, "utf8") : "";',
      "    if (current !== before) break;",
      "    await Bun.sleep(25);",
      "  }",
      "  await Bun.sleep(delay);",
      "  for (const path of fences) rmSync(path, { force: true });",
      "})();",
    ].join("\n");
    const child = Bun.spawn([process.execPath, "-e", script], {
      cwd: scratch.root,
      env: {
        ...process.env,
        GH616_EVENTS: scratch.eventsPath,
        GH616_FENCES: JSON.stringify(fencePaths),
        GH616_DELAY: "3200",
        GH616_READY: readyPath,
      },
      stdout: "ignore",
      stderr: "ignore",
    });
    const deadline = Date.now() + 10_000;
    while (!existsSync(readyPath)) {
      if (Date.now() > deadline) throw new Error("delayed fence releaser did not start");
      await Bun.sleep(10);
    }
    return { exited: child.exited, readyPath };
  };

  const gh616StepDoneOutcome = async (
    scratch: GH543Scratch,
    flags: readonly string[] = [],
    extraEnvironment: Readonly<Record<string, string>> = {},
  ): Promise<GH616RunOutcome> =>
    runGH616Entrypoint(
      scratch,
      ["--json", "step", "done", GH543_REF, GH543_STEPS[0] as string, "--role", "coder", ...flags],
      extraEnvironment,
    );

  const assertGH616Landed = (
    scratch: GH543Scratch,
    before: {
      readonly eventCount: number;
      readonly head: string;
      readonly commits: number;
    },
    outcome: GH616RunOutcome,
  ): void => {
    expect(
      outcome.exitCode,
      `step done failed: ${JSON.stringify(outcome.envelope?.error ?? outcome.envelope)}`,
    ).toBe(0);
    const events = readFileSync(scratch.eventsPath, "utf8")
      .split("\n")
      .filter((line) => line.length > 0)
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(events).toHaveLength(before.eventCount + 1);
    const appended = events.at(-1);
    expect(appended?.kind).toBe("step.done");
    expect(appended?.writer).toBe("step");
    expect((appended?.payload as Record<string, unknown>)?.step).toBe(GH543_STEPS[0] as string);
    expect(gh543Head(scratch)).not.toBe(before.head);
    expect(gh543Commits(scratch)).toBe(before.commits + 1);
    expect(dataOf(outcome).commitSha).toBe(gh543Head(scratch));
  };

  test("no --wait-ms and no JAISHIP_STATE_FENCE_WAIT_MS keeps the 2500 ms default bound and refuses state.lock.busy within stateWriteMs 6000 ms with no partial state or commit", async () => {
    expect(STEP_DONE_FENCE_WAIT_MS).toBe(2500);
    expect(STEP_DONE_FENCE_WAIT_MS * 2).toBeLessThanOrEqual(STEP_DONE_PART_BOUNDS_MS.stateWriteMs);
    expect(STEP_DONE_PART_BOUNDS_MS.stateWriteMs).toBe(6000);
    const scratch = await createGH543Scratch({ recorded: "green" });
    const fences = holdGH616Fences(scratch);
    const ledgersBefore = gh543LedgerFiles(scratch.stateRoot);
    const eventsBefore = readFileSync(scratch.eventsPath, "utf8");
    const headBefore = gh543Head(scratch);
    const commitsBefore = gh543Commits(scratch);

    const outcome = await gh616StepDoneOutcome(scratch);

    expect(outcome.exitCode, JSON.stringify(outcome.envelope?.error ?? outcome.envelope)).toBe(2);
    const error = outcome.envelope?.error as
      | {
          readonly code?: unknown;
          readonly bound?: unknown;
          readonly maxWaitMs?: unknown;
          readonly attempts?: unknown;
          readonly elapsedMs?: unknown;
        }
      | undefined;
    expect(String(error?.code)).toBe("state.lock.busy");
    expect(error?.bound).toBe(2500);
    expect(error?.maxWaitMs).toBe(30000);
    expect(error?.bound).not.toBe(error?.maxWaitMs);
    expect(typeof error?.attempts).toBe("number");
    expect(Number(error?.attempts)).toBeGreaterThanOrEqual(1);
    expect(typeof error?.elapsedMs).toBe("number");
    expect(Number(error?.elapsedMs)).toBeGreaterThanOrEqual(0);
    expect(Number(error?.elapsedMs)).toBeLessThanOrEqual(6000);

    for (const path of fences.paths) {
      expect(existsSync(path)).toBe(true);
      expect(readFileSync(path, "utf8")).toBe(fences.content);
    }
    expect(gh543LedgerFiles(scratch.stateRoot)).toEqual(ledgersBefore);
    expect(readFileSync(scratch.eventsPath, "utf8")).toBe(eventsBefore);
    expect(gh543Head(scratch)).toBe(headBefore);
    expect(gh543Commits(scratch)).toBe(commitsBefore);
  }, 60_000);

  for (const vector of [
    { name: "--wait-ms 5000", flags: ["--wait-ms", "5000"], extraEnvironment: {} },
    {
      name: "JAISHIP_STATE_FENCE_WAIT_MS=5000",
      flags: [],
      extraEnvironment: { [`${SYNTHETIC_BRAND.environmentPrefix}STATE_FENCE_WAIT_MS`]: "5000" },
    },
  ] as const) {
    test(`${vector.name} waits past 2500 ms against a held fence released before 5000 ms and lands one step.done event and one commit`, async () => {
      const scratch = await createGH543Scratch({ recorded: "green" });
      const fences = holdGH616Fences(scratch);
      const eventsBeforeCount = readFileSync(scratch.eventsPath, "utf8")
        .split("\n")
        .filter((line) => line.length > 0).length;
      const before = {
        eventCount: eventsBeforeCount,
        head: gh543Head(scratch),
        commits: gh543Commits(scratch),
      };
      const releaser = await startDelayedFenceReleaser(scratch, fences.paths);
      const startedAt = Date.now();
      try {
        const outcome = await gh616StepDoneOutcome(
          scratch,
          [...vector.flags],
          vector.extraEnvironment,
        );
        const wallElapsedMs = Date.now() - startedAt;
        assertGH616Landed(scratch, before, outcome);
        // The released fence lands the commit only after the held wait exceeded
        // the old 2500 ms clamp and stayed within the 5000 ms ask.
        expect(wallElapsedMs).toBeGreaterThan(2500);
      } finally {
        rmSync(releaser.readyPath, { force: true });
        for (const path of fences.paths) rmSync(path, { force: true });
        await releaser.exited.catch(() => 0);
      }
    }, 90_000);
  }
});

describe("GH-543 repeatable five-concurrent-lane step done latency protocol (TC-10)", () => {
  test("five concurrent lanes of ten sequential production step done calls on one shared mature 90000-record root collect at least 50 telemetry samples with nearest-rank median under 30000 ms, p90 under 90000 ms and empty breaches", async () => {
    const LANES = 5;
    const STEPS_PER_LANE = 10;
    mkdirSync(join(process.cwd(), "tmp", "tmpdir"), { recursive: true });
    const sharedHostRoot = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh543-tc10-host-"));
    extraRoots.push(sharedHostRoot);
    let matureLedgerBytes = 0;
    const lanes: GH543Scratch[] = [];
    const first = await createGH543Scratch({
      recorded: "green",
      stepIds: GH543_STEPS.slice(0, STEPS_PER_LANE),
      sharedHostRoot,
      seedState: (stateRoot) => {
        matureLedgerBytes = seedGH543MatureRoot(stateRoot);
      },
    });
    lanes.push(first);
    const identityMarker = join(first.root, ".git", "project-identity.json");
    expect(existsSync(identityMarker)).toBe(true);
    for (let lane = 1; lane < LANES; lane += 1) {
      const laneIndex = lane;
      lanes.push(
        await createGH543Scratch({
          recorded: "green",
          stepIds: GH543_STEPS.slice(0, STEPS_PER_LANE),
          sharedHostRoot,
          sharedIdentityMarker: identityMarker,
          prepare: ({ root: laneRoot }) => {
            writeFileSync(
              join(laneRoot, `lane-${String(laneIndex)}.txt`),
              `lane ${String(laneIndex)}\n`,
              "utf8",
            );
            git(laneRoot, ["add", `lane-${String(laneIndex)}.txt`]);
            git(laneRoot, ["commit", "-m", `chore: lane ${String(laneIndex)} variant`]);
          },
        }),
      );
    }
    expect(matureLedgerBytes).toBeGreaterThan(10 * 1024 * 1024);
    for (const lane of lanes) expect(lane.stateRoot).toBe(first.stateRoot);

    const returnedSamples = await Promise.all(
      lanes.map(async (scratch, laneIndex) => {
        const totals: number[] = [];
        for (const step of GH543_STEPS.slice(0, STEPS_PER_LANE)) {
          const outcome = await run(scratch, ["step", "done", GH543_REF, step, "--role", "coder"]);
          expect(
            outcome.exitCode,
            `lane ${String(laneIndex)} step ${step}: ${JSON.stringify(outcome.envelope?.error ?? outcome.envelope)}`,
          ).toBe(0);
          expect(
            existsSync(scratch.markerPath),
            `lane ${String(laneIndex)} ran the cited marker command`,
          ).toBe(false);
          const telemetry = dataOf(outcome).telemetry as Record<string, unknown> | undefined;
          expect(telemetry).toBeDefined();
          if (telemetry === undefined) continue;
          assertGH543Telemetry(telemetry, step, {
            expectRecorded: true,
            expectEmptyBreaches: true,
          });
          totals.push(Number(telemetry.totalMs));
        }
        return totals;
      }),
    );

    const samples: number[] = [];
    const telemetryPath = join(
      first.stateRoot,
      "command-telemetry",
      GH543_REF,
      "command-telemetry.jsonl",
    );
    expect(existsSync(telemetryPath), "shared telemetry file").toBe(true);
    if (existsSync(telemetryPath)) {
      const lines = readFileSync(telemetryPath, "utf8")
        .split("\n")
        .filter((line) => line.length > 0);
      expect(lines).toHaveLength(LANES * STEPS_PER_LANE);
      for (const line of lines) {
        const record = JSON.parse(line) as Record<string, unknown>;
        expect(record.schemaId).toBe(GH543_TELEMETRY_SCHEMA_ID);
        assertGH543Telemetry(record, String(record.step), {
          expectRecorded: false,
          expectEmptyBreaches: true,
        });
        samples.push(Number(record.totalMs));
      }
    }
    for (const laneSamples of returnedSamples) {
      expect(laneSamples).toHaveLength(STEPS_PER_LANE);
    }

    expect(samples.length).toBeGreaterThanOrEqual(50);
    const sorted = [...samples].sort((left, right) => left - right);
    const median = nearestRank(sorted, 50);
    const p90 = nearestRank(sorted, 90);
    expect(median).toBeLessThan(30_000);
    expect(p90).toBeLessThan(90_000);
  }, 180_000);
});

describe("GH-543 two concurrent lanes on one mature shared state root (RFIND-17, AC-04, AC-11, AC-12)", () => {
  test("two repositories sharing one mature 90000-record state root run step done concurrently with no state.lock.busy refusal and stateWriteMs within 6000 ms", async () => {
    expect(STEP_DONE_FENCE_WAIT_MS).toBe(2500);
    expect(STEP_DONE_PART_BOUNDS_MS.stateWriteMs).toBe(6000);
    mkdirSync(join(process.cwd(), "tmp", "tmpdir"), { recursive: true });
    const sharedHostRoot = mkdtempSync(join(process.cwd(), "tmp", "tmpdir", "gh543-lanes-host-"));
    extraRoots.push(sharedHostRoot);
    let matureLedgerBytes = 0;
    const laneA = await createGH543Scratch({
      recorded: "green",
      stepIds: GH543_STEPS.slice(0, 2),
      sharedHostRoot,
      seedState: (stateRoot) => {
        matureLedgerBytes = seedGH543MatureRoot(stateRoot);
      },
    });
    const identityMarker = join(laneA.root, ".git", "project-identity.json");
    const laneB = await createGH543Scratch({
      recorded: "green",
      stepIds: GH543_STEPS.slice(0, 2),
      sharedHostRoot,
      sharedIdentityMarker: identityMarker,
      prepare: ({ root: laneRoot }) => {
        writeFileSync(join(laneRoot, "lane-b.txt"), "lane b\n", "utf8");
        git(laneRoot, ["add", "lane-b.txt"]);
        git(laneRoot, ["commit", "-m", "chore: lane b variant"]);
      },
    });
    expect(matureLedgerBytes).toBeGreaterThan(10 * 1024 * 1024);
    expect(laneB.stateRoot).toBe(laneA.stateRoot);

    const [outcomeA, outcomeB] = await Promise.all([
      run(laneA, ["step", "done", GH543_REF, GH543_STEPS[0] as string, "--role", "coder"]),
      run(laneB, ["step", "done", GH543_REF, GH543_STEPS[1] as string, "--role", "coder"]),
    ]);
    for (const [label, outcome, step] of [
      ["lane A", outcomeA, GH543_STEPS[0] as string],
      ["lane B", outcomeB, GH543_STEPS[1] as string],
    ] as const) {
      expect(
        outcome.exitCode,
        `${label} outcome: ${JSON.stringify(outcome.envelope?.error ?? outcome.envelope)}`,
      ).toBe(0);
      expect(gh543RefusalText(outcome)).not.toContain("state.lock.busy");
      const telemetry = dataOf(outcome).telemetry as Record<string, unknown> | undefined;
      expect(telemetry, `${label} telemetry`).toBeDefined();
      if (telemetry === undefined) continue;
      assertGH543Telemetry(telemetry, step, {
        expectRecorded: true,
        expectEmptyBreaches: true,
      });
      const parts = telemetry.parts as Record<string, unknown>;
      expect(Number(parts.stateWriteMs)).toBeLessThan(6000);
    }
  }, 120_000);
});

describe("GH-543 production step done hook and signing bypass with alreadyDone rerun (TC-06)", () => {
  test("a gpgsign repository with a sleeping pre-commit hook and fake gpg and commitlint on PATH lands one unsigned commit with zero hook and signing durations and no hook or gpg marker, and a rerun returns alreadyDone without admission, commitlint, hook, gpg or commit", async () => {
    let hookMarker = "";
    let gpgMarker = "";
    let commitlintMarker = "";
    let fakeBin = "";
    const originalPath = process.env.PATH;
    try {
      const scratch = await createGH543Scratch({
        recorded: "green",
        stepIds: [GH543_STEPS[0] as string],
        prepare: ({ base, root, markersDir }) => {
          hookMarker = join(markersDir, "hook.marker");
          gpgMarker = join(markersDir, "gpg.marker");
          commitlintMarker = join(markersDir, "commitlint.marker");
          fakeBin = join(base, "fake-bin");
          mkdirSync(fakeBin, { recursive: true });
          const hookPath = join(root, ".git/hooks/pre-commit");
          writeFileSync(
            hookPath,
            `#!/bin/sh\nprintf 'hook\\n' >> ${shellQuoted(hookMarker)}\nsleep 10\n`,
            "utf8",
          );
          chmodSync(hookPath, 0o755);
          const gpgPath = join(fakeBin, "gpg");
          writeFileSync(
            gpgPath,
            `#!/bin/sh\nprintf 'gpg\\n' >> ${shellQuoted(gpgMarker)}\nexit 1\n`,
            "utf8",
          );
          chmodSync(gpgPath, 0o755);
          const commitlintPath = join(fakeBin, "commitlint");
          writeFileSync(
            commitlintPath,
            `#!/bin/sh\nprintf 'commitlint\\n' >> ${shellQuoted(commitlintMarker)}\nexit 0\n`,
            "utf8",
          );
          chmodSync(commitlintPath, 0o755);
          writeFileSync(join(root, ".commitlintrc.json"), '{"extends":[]}\n', "utf8");
          git(root, ["add", ".commitlintrc.json"]);
          git(root, [
            "commit",
            "--no-verify",
            "--no-gpg-sign",
            "-m",
            "chore: configure commitlint",
          ]);
          git(root, ["config", "commit.gpgsign", "true"]);
          git(root, ["config", "user.signingkey", "GH-543-fake-key"]);
          process.env.PATH = `${fakeBin}:${originalPath ?? ""}`;
        },
      });
      const commitsBefore = gh543Commits(scratch);
      const headBefore = gh543Head(scratch);

      const first = await run(scratch, [
        "step",
        "done",
        GH543_REF,
        GH543_STEPS[0] as string,
        "--role",
        "coder",
      ]);
      expect(
        first.exitCode,
        `first step done failed: ${JSON.stringify(first.envelope?.error ?? first.envelope)}`,
      ).toBe(0);
      const firstTelemetry = dataOf(first).telemetry as Record<string, unknown>;
      expect(firstTelemetry).toBeDefined();
      assertGH543Telemetry(firstTelemetry, GH543_STEPS[0] as string, {
        expectRecorded: true,
      });
      const firstParts = firstTelemetry.parts as Record<string, unknown>;
      expect(firstParts.commitHooksMs).toBe(0);
      expect(firstParts.signingMs).toBe(0);

      expect(existsSync(hookMarker)).toBe(false);
      expect(existsSync(gpgMarker)).toBe(false);
      expect(existsSync(commitlintMarker)).toBe(true);
      expect(gh543Commits(scratch)).toBe(commitsBefore + 1);
      expect(gh543Head(scratch)).not.toBe(headBefore);
      const commitObject = git(scratch.root, ["cat-file", "commit", "HEAD"]);
      expect(commitObject).not.toContain("gpgsig");

      // Record a latest red gate outcome after the done step: a rerun that
      // reached admission would refuse, so success proves alreadyDone runs
      // before admission.
      const currentLines = readFileSync(scratch.eventsPath, "utf8")
        .split("\n")
        .filter((line) => line.length > 0);
      const sequences = currentLines.map(
        (line) => (JSON.parse(line) as { readonly sequence?: number }).sequence ?? 0,
      );
      const nextSequence = Math.max(...sequences) + 1;
      const withRed = `${currentLines.join("\n")}\n${gh543EventLine(
        nextSequence,
        "gate.outcome",
        "verify",
        gh543RedGatePayload(),
      )}`;
      writeFileSync(scratch.eventsPath, withRed, "utf8");
      git(scratch.root, ["add", `${scratch.folder}/events.jsonl`]);
      git(scratch.root, [
        "commit",
        "--no-verify",
        "--no-gpg-sign",
        "-m",
        "test: record a red outcome after the step landed",
      ]);
      const headAfterRed = gh543Head(scratch);
      const commitsAfterRed = gh543Commits(scratch);
      const eventsAfterRed = readFileSync(scratch.eventsPath, "utf8");
      const commitlintBeforeRerun = readFileSync(commitlintMarker, "utf8");
      expect(commitlintBeforeRerun.length).toBeGreaterThan(0);

      const rerun = await run(scratch, [
        "step",
        "done",
        GH543_REF,
        GH543_STEPS[0] as string,
        "--role",
        "coder",
      ]);
      expect(
        rerun.exitCode,
        `alreadyDone rerun failed: ${JSON.stringify(rerun.envelope?.error ?? rerun.envelope)}`,
      ).toBe(0);
      const rerunData = dataOf(rerun);
      expect(rerunData.alreadyDone).toBe(true);
      expect(rerunData.appended).toBe(false);
      expect(rerunData.status).toBe("done");
      expect(gh543Head(scratch)).toBe(headAfterRed);
      expect(gh543Commits(scratch)).toBe(commitsAfterRed);
      expect(readFileSync(scratch.eventsPath, "utf8")).toBe(eventsAfterRed);
      expect(existsSync(hookMarker)).toBe(false);
      expect(existsSync(gpgMarker)).toBe(false);
      expect(readFileSync(commitlintMarker, "utf8")).toBe(commitlintBeforeRerun);
    } finally {
      if (originalPath === undefined) delete process.env.PATH;
      else process.env.PATH = originalPath;
    }
  }, 60_000);
});

const IMPACT_PROBE_SOURCE = "packages/core/src/domain/impact-probe.ts";
const IMPACT_PROBE_TEST = "tests/behaviour/impact-pin.test.ts";
const IMPACT_PROBE_DOC = "doc/guides/impact-pin.md";
const IMPACT_PROBE_SYMBOL = "impactProbeSymbol";
const IMPACT_PROBE_LITERAL = "behaviour.probe.literal";

const impactProbeSource = (): string =>
  `export const ${IMPACT_PROBE_SYMBOL} = "${IMPACT_PROBE_LITERAL}";\n`;
const impactProbeTest = (): string => `export const pin = ${IMPACT_PROBE_SYMBOL};\n`;
const impactProbeDoc = (): string => `The guide quotes \`${IMPACT_PROBE_LITERAL}\`.\n`;

const seedPinningCorpus = (repo: string): void => {
  mkdirSync(join(repo, "tests/behaviour"), { recursive: true });
  writeFileSync(join(repo, IMPACT_PROBE_TEST), impactProbeTest(), "utf8");
  mkdirSync(join(repo, "doc/guides"), { recursive: true });
  writeFileSync(join(repo, IMPACT_PROBE_DOC), impactProbeDoc(), "utf8");
};

const commitImpactSource = (repo: string): void => {
  mkdirSync(join(repo, "packages/core/src/domain"), { recursive: true });
  writeFileSync(join(repo, IMPACT_PROBE_SOURCE), impactProbeSource(), "utf8");
  git(repo, ["add", IMPACT_PROBE_SOURCE]);
  git(repo, ["commit", "-m", `feat(${REF}): land the impact probe source`]);
};

const commitImpactFixture = (repo: string): void => {
  seedPinningCorpus(repo);
  mkdirSync(join(repo, "packages/core/src/domain"), { recursive: true });
  writeFileSync(join(repo, IMPACT_PROBE_SOURCE), impactProbeSource(), "utf8");
  git(repo, ["add", IMPACT_PROBE_SOURCE, IMPACT_PROBE_TEST, IMPACT_PROBE_DOC]);
  git(repo, ["commit", "-m", `feat(${REF}): seed the impact pin fixture`]);
};

const impactForm = (
  options: {
    readonly paths?: readonly string[];
    readonly answers?: readonly { readonly path: string; readonly reason: string }[];
  } = {},
): string => {
  const paths = options.paths ?? [IMPACT_PROBE_SOURCE];
  let form = CONTRACT_FORM.replace(
    'paths: ["packages/core/src/domain/probe.ts"]',
    `paths: [${paths.map((path) => `"${path}"`).join(", ")}]`,
  );
  if (options.answers !== undefined) {
    form = form.replace(
      "work:\n  phases:",
      [
        "work:",
        "  impactAnswers:",
        ...options.answers.map(
          (answer) => `    - {path: "${answer.path}", reason: "${answer.reason}"}`,
        ),
        "  phases:",
      ].join("\n"),
    );
  }
  return form;
};

const impactAnsweredWorkForm = (): string =>
  [
    "work:",
    "  impactAnswers:",
    `    - {path: "${IMPACT_PROBE_DOC}", reason: "the document already describes the behaviour"}`,
    `    - {path: "${IMPACT_PROBE_TEST}", reason: "the test only asserts the existing symbol"}`,
    "  phases:",
    '    - {id: "PH-01", title: "Deliver the probe", goal: "the probe lands",',
    `       criteria: ["AC-01"], paths: ["${IMPACT_PROBE_SOURCE}"], dependsOn: [],`,
    '       verify: [{argv: ["git", "diff", "--check"], cwd: ".", origin: "author"}],',
    '       steps: [{id: "PH-01-S01", action: "Write the probe", verify: [{gate: "pnpm check"}]}],',
    "       handover: {required: false, nextInputs: []}}",
    "",
  ].join("\n");

const capsuleEventsOf = (root: string): readonly { readonly kind?: string }[] => {
  const path = join(root, FOLDER, "events.jsonl");
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as { readonly kind?: string });
};

describe("TC-02 GH-544 production composition enforces undeclared impact pins", () => {
  test("set refuses an undeclared pin with zero side effects and lands after declaring or answering it", async () => {
    const variants: readonly [string, () => string][] = [
      [
        "declared",
        () =>
          impactForm({
            paths: [IMPACT_PROBE_SOURCE, IMPACT_PROBE_DOC, IMPACT_PROBE_TEST],
          }),
      ],
      [
        "answered",
        () =>
          impactForm({
            answers: [
              { path: IMPACT_PROBE_DOC, reason: "the document already describes the behaviour" },
              { path: IMPACT_PROBE_TEST, reason: "the test only asserts the existing symbol" },
            ],
          }),
      ],
    ];
    for (const [name, acceptedForm] of variants) {
      const composition = await buildComposition();
      commitImpactFixture(composition.root);
      mkdirSync(join(composition.root, "tmp", "forms"), { recursive: true });
      const refusedPath = join(composition.root, `tmp/forms/refused-${name}.yaml`);
      writeFileSync(refusedPath, impactForm(), "utf8");
      const headBefore = git(composition.root, ["rev-parse", "HEAD"]).trim();
      const contractPath = join(composition.root, FOLDER, `chg-${REF}-contract.yaml`);
      const eventsPath = join(composition.root, FOLDER, "events.jsonl");

      const refused = await run(composition, [
        "contract",
        "set",
        REF,
        "--from-file",
        refusedPath,
        "--role",
        "contract-author",
      ]);
      expect(refused.exitCode, name).not.toBe(0);
      const error = refused.envelope?.error as
        | { readonly code?: unknown; readonly summary?: unknown }
        | undefined;
      expect(error?.code, name).toBe("change.impact.undeclared");
      const refusalText = JSON.stringify(refused.envelope?.error ?? {});
      expect(refusalText, name).toContain(IMPACT_PROBE_SOURCE);
      expect(refusalText, name).toContain(IMPACT_PROBE_DOC);
      expect(refusalText, name).toContain(IMPACT_PROBE_LITERAL);
      expect(refusalText, name).toContain(
        impactPinDetail({
          sourcePath: IMPACT_PROBE_SOURCE,
          path: IMPACT_PROBE_DOC,
          identifier: IMPACT_PROBE_LITERAL,
        }),
      );
      expect(existsSync(contractPath), name).toBe(false);
      expect(existsSync(eventsPath), name).toBe(false);
      expect(git(composition.root, ["rev-parse", "HEAD"]).trim(), name).toBe(headBefore);

      const acceptedPath = join(composition.root, `tmp/forms/accepted-${name}.yaml`);
      writeFileSync(acceptedPath, acceptedForm(), "utf8");
      const landed = await run(composition, [
        "contract",
        "set",
        REF,
        "--from-file",
        acceptedPath,
        "--role",
        "contract-author",
      ]);
      expect(landed.exitCode, name).toBe(0);
      expect(dataOf(landed).revision, name).toBe(1);
      expect(existsSync(contractPath), name).toBe(true);
      expect(
        capsuleEventsOf(composition.root).filter((event) => event.kind === "contract.written"),
        name,
      ).toHaveLength(1);
      expect(git(composition.root, ["rev-parse", "HEAD"]).trim(), name).not.toBe(headBefore);
    }
  }, 30_000);

  test("the production impact corpus skips a referring file over 256 KiB", async () => {
    const composition = await buildComposition({
      seed: (repo) => {
        mkdirSync(join(repo, "packages/core/src/domain"), { recursive: true });
        writeFileSync(join(repo, IMPACT_PROBE_SOURCE), impactProbeSource(), "utf8");
        mkdirSync(join(repo, "tests/behaviour"), { recursive: true });
        writeFileSync(
          join(repo, IMPACT_PROBE_TEST),
          `${"x".repeat(256 * 1024)}${IMPACT_PROBE_SYMBOL}\n`,
          "utf8",
        );
      },
    });
    mkdirSync(join(composition.root, "tmp", "forms"), { recursive: true });
    const formPath = join(composition.root, "tmp/forms/oversized.yaml");
    writeFileSync(formPath, impactForm(), "utf8");
    const written = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      formPath,
      "--role",
      "contract-author",
    ]);
    expect(written.exitCode).toBe(0);
    expect(dataOf(written).revision).toBe(1);
  }, 30_000);

  test("the production impact corpus stops at the 5000-file cap before a later pinning file", async () => {
    const composition = await buildComposition({
      seed: (repo) => {
        mkdirSync(join(repo, "packages/core/src/domain"), { recursive: true });
        writeFileSync(join(repo, IMPACT_PROBE_SOURCE), impactProbeSource(), "utf8");
        mkdirSync(join(repo, "tests/behaviour"), { recursive: true });
        for (let index = 0; index < 5000; index += 1) {
          writeFileSync(
            join(repo, "tests/behaviour", `a${String(index).padStart(4, "0")}.test.ts`),
            "export const filler = 1;\n",
            "utf8",
          );
        }
        writeFileSync(join(repo, IMPACT_PROBE_TEST), impactProbeTest(), "utf8");
      },
    });
    mkdirSync(join(composition.root, "tmp", "forms"), { recursive: true });
    const formPath = join(composition.root, "tmp/forms/capped.yaml");
    writeFileSync(formPath, impactForm(), "utf8");
    const written = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      formPath,
      "--role",
      "contract-author",
    ]);
    expect(written.exitCode).toBe(0);
    expect(dataOf(written).revision).toBe(1);
  }, 30_000);

  test("revise refuses an undeclared pin and lint change and preflight report it until declared", async () => {
    const composition = await buildComposition({ seed: seedPinningCorpus });
    mkdirSync(join(composition.root, "tmp", "forms"), { recursive: true });
    const initialPath = join(composition.root, "tmp/forms/initial.yaml");
    writeFileSync(initialPath, impactForm(), "utf8");
    const written = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      initialPath,
      "--role",
      "contract-author",
    ]);
    expect(written.exitCode).toBe(0);
    expect(dataOf(written).revision).toBe(1);

    commitImpactSource(composition.root);

    const contractPath = join(composition.root, FOLDER, `chg-${REF}-contract.yaml`);
    const eventsPath = join(composition.root, FOLDER, "events.jsonl");
    const contractBytes = (): string => readFileSync(contractPath, "utf8");

    const beforeLintFiles = nonEventFolderBytes(composition.root, FOLDER);
    const beforeLintBytes = contractBytes();
    const lintFail = await run(composition, ["lint", "change", REF]);
    expect(lintFail.exitCode).toBe(1);
    const lintError = lintFail.envelope?.error as
      | { readonly code?: unknown; readonly summary?: unknown }
      | undefined;
    const lintDetail = lintFail.envelope?.detail as
      | {
          readonly field?: unknown;
          readonly report?: {
            readonly findings?: readonly {
              readonly code?: unknown;
              readonly field?: unknown;
              readonly identifier?: unknown;
              readonly detail?: unknown;
            }[];
          };
        }
      | undefined;
    expect(lintError?.code).toBe("change.impact.undeclared");
    expect(lintDetail?.field).toBe(IMPACT_PROBE_DOC);
    const lintFinding = lintDetail?.report?.findings?.find(
      (finding) => finding.code === "change.impact.undeclared",
    );
    const sharedPinDetail = impactPinDetail({
      sourcePath: IMPACT_PROBE_SOURCE,
      path: IMPACT_PROBE_DOC,
      identifier: IMPACT_PROBE_LITERAL,
    });
    expect(lintFinding).toMatchObject({
      code: "change.impact.undeclared",
      field: IMPACT_PROBE_DOC,
      identifier: IMPACT_PROBE_LITERAL,
    });
    expect(String(lintFinding?.detail)).toContain(IMPACT_PROBE_SOURCE);
    expect(lintFinding?.detail).toBe(sharedPinDetail);
    expect(String(lintError?.summary)).toContain(IMPACT_PROBE_DOC);
    expect(String(lintError?.summary)).toContain(IMPACT_PROBE_LITERAL);
    expect(contractBytes()).toBe(beforeLintBytes);
    expect(nonEventFolderBytes(composition.root, FOLDER)).toEqual(beforeLintFiles);

    const beforePreflightFiles = nonEventFolderBytes(composition.root, FOLDER);
    const preflightFail = await run(composition, ["preflight", REF]);
    expect(preflightFail.exitCode).toBe(1);
    const preflightError = preflightFail.envelope?.error as
      | { readonly code?: unknown; readonly summary?: unknown }
      | undefined;
    const preflightDetail = preflightFail.envelope?.detail as
      | {
          readonly field?: unknown;
          readonly report?: {
            readonly checks?: readonly {
              readonly id?: unknown;
              readonly status?: unknown;
              readonly misses?: readonly {
                readonly category?: unknown;
                readonly check?: unknown;
                readonly code?: unknown;
                readonly field?: unknown;
                readonly subject?: unknown;
                readonly detail?: unknown;
              }[];
            }[];
          };
        }
      | undefined;
    expect(preflightError?.code).toBe("change.impact.undeclared");
    expect(preflightDetail?.field).toBe(IMPACT_PROBE_DOC);
    const impactCheck = preflightDetail?.report?.checks?.find((check) => check.id === "impact");
    expect(impactCheck).toMatchObject({ id: "impact", status: "miss" });
    const impactMiss = impactCheck?.misses?.[0];
    expect(impactMiss).toMatchObject({
      category: "impact",
      check: "impact",
      code: "change.impact.undeclared",
      field: IMPACT_PROBE_DOC,
      subject: IMPACT_PROBE_DOC,
    });
    expect(String(impactMiss?.detail)).toContain(IMPACT_PROBE_SOURCE);
    expect(String(impactMiss?.detail)).toContain(IMPACT_PROBE_LITERAL);
    expect(impactMiss?.detail).toBe(sharedPinDetail);
    expect(contractBytes()).toBe(beforeLintBytes);
    expect(nonEventFolderBytes(composition.root, FOLDER)).toEqual(beforePreflightFiles);

    const reviseRefusedPath = join(composition.root, "tmp/forms/revise-refused.yaml");
    writeFileSync(
      reviseRefusedPath,
      '{section: "criteria", item: {type: "example", statement: "the revised probe runs"}}\n',
      "utf8",
    );
    const reviseHeadBefore = git(composition.root, ["rev-parse", "HEAD"]).trim();
    const reviseBytesBefore = contractBytes();
    const reviseEventsBefore = readFileSync(eventsPath, "utf8");
    const reviseRefused = await run(composition, [
      "contract",
      "revise",
      REF,
      "--id",
      "AC-01",
      "--reason",
      "tighten the criterion",
      "--from-file",
      reviseRefusedPath,
      "--role",
      "contract-author",
    ]);
    expect(reviseRefused.exitCode).not.toBe(0);
    const reviseRefusalError = reviseRefused.envelope?.error as
      | { readonly code?: unknown; readonly summary?: unknown }
      | undefined;
    expect(reviseRefusalError?.code).toBe("change.impact.undeclared");
    expect(String(reviseRefusalError?.summary)).toContain(IMPACT_PROBE_DOC);
    expect(String(reviseRefusalError?.summary)).toContain(IMPACT_PROBE_LITERAL);
    expect(contractBytes()).toBe(reviseBytesBefore);
    expect(readFileSync(eventsPath, "utf8")).toBe(reviseEventsBefore);
    expect(git(composition.root, ["rev-parse", "HEAD"]).trim()).toBe(reviseHeadBefore);

    const clearedPath = join(composition.root, "tmp/forms/cleared.yaml");
    writeFileSync(clearedPath, impactAnsweredWorkForm(), "utf8");
    const cleared = await run(composition, [
      "contract",
      "set",
      REF,
      "--section",
      "work",
      "--from-file",
      clearedPath,
      "--role",
      "contract-author",
    ]);
    expect(cleared.exitCode).toBe(0);
    expect(dataOf(cleared).revision).toBe(2);

    const beforePassFiles = nonEventFolderBytes(composition.root, FOLDER);
    const lintPass = await run(composition, ["lint", "change", REF]);
    expect(lintPass.exitCode).toBe(0);
    expect(dataOf(lintPass).verdict).toBe("pass");
    expect(nonEventFolderBytes(composition.root, FOLDER)).toEqual(beforePassFiles);

    const preflightPass = await run(composition, ["preflight", REF]);
    expect(preflightPass.exitCode).toBe(0);
    expect(dataOf(preflightPass).verdict).toBe("pass");
    const passImpact = (dataOf(preflightPass).checks as readonly { readonly id?: unknown }[]).find(
      (check) => check.id === "impact",
    ) as { readonly id?: unknown; readonly status?: unknown } | undefined;
    expect(passImpact?.status).toBe("pass");
    expect(nonEventFolderBytes(composition.root, FOLDER)).toEqual(beforePassFiles);
  }, 30_000);
});

const comparePinsByText = (
  left: { readonly sourcePath: string; readonly path: string; readonly identifier: string },
  right: { readonly sourcePath: string; readonly path: string; readonly identifier: string },
): number =>
  (left.sourcePath < right.sourcePath ? -1 : left.sourcePath > right.sourcePath ? 1 : 0) ||
  (left.path < right.path ? -1 : left.path > right.path ? 1 : 0) ||
  (left.identifier < right.identifier ? -1 : left.identifier > right.identifier ? 1 : 0);

const lintWarningsOf = (outcome: {
  readonly envelope?: Record<string, unknown>;
}): readonly { readonly kind?: unknown; readonly detail?: unknown }[] => {
  const data = outcome.envelope?.data as
    | { readonly warnings?: readonly { readonly kind?: unknown; readonly detail?: unknown }[] }
    | undefined;
  const detail = outcome.envelope?.detail as
    | {
        readonly report?: {
          readonly warnings?: readonly { readonly kind?: unknown; readonly detail?: unknown }[];
        };
      }
    | undefined;
  return data?.warnings ?? detail?.report?.warnings ?? [];
};

const preflightChecksOf = (outcome: {
  readonly envelope?: Record<string, unknown>;
}): readonly { readonly id?: unknown; readonly status?: unknown; readonly detail?: unknown }[] => {
  const data = outcome.envelope?.data as
    | { readonly checks?: readonly { readonly id?: unknown; readonly detail?: unknown }[] }
    | undefined;
  const detail = outcome.envelope?.detail as
    | {
        readonly report?: {
          readonly checks?: readonly { readonly id?: unknown; readonly detail?: unknown }[];
        };
      }
    | undefined;
  return data?.checks ?? detail?.report?.checks ?? [];
};

describe("TC-12..17 GH-544 production impact scan bounds, diagnostics, caching and oversize sources", () => {
  test("the production scan satisfies hermetic derivation, cutoff, determinism and corpus-bound properties over the seeded fixture", async () => {
    const sourcePath = "packages/core/src/domain/impact-property-probe.ts";
    const oversizePath = "tests/behaviour/impact-oversize.json";
    const composition = await buildComposition({
      seed: (repo) => {
        mkdirSync(join(repo, "packages/core/src/domain"), { recursive: true });
        writeFileSync(
          join(repo, sourcePath),
          [
            'export const uniquePinnedSymbol = "behaviour.property.literal";',
            "export const thricePinnedSymbol = 1;",
            "export const fourTimesPinnedSymbol = 2;",
            "const localOnlySymbol = 3;",
            "// export const commentedPinnedSymbol = 4;",
            "",
          ].join("\n"),
          "utf8",
        );
        mkdirSync(join(repo, "tests/behaviour"), { recursive: true });
        writeFileSync(
          join(repo, "tests/behaviour/impact-unique.test.ts"),
          "uniquePinnedSymbol\nlocalOnlySymbol\n",
          "utf8",
        );
        writeFileSync(
          join(repo, "tests/behaviour/impact-literal.test.ts"),
          "behaviour.property.literal\n",
          "utf8",
        );
        for (const index of [1, 2, 3]) {
          writeFileSync(
            join(repo, `tests/behaviour/impact-thrice-${String(index)}.test.ts`),
            "thricePinnedSymbol\n",
            "utf8",
          );
        }
        for (const index of [1, 2, 3, 4]) {
          writeFileSync(
            join(repo, `tests/behaviour/impact-four-${String(index)}.test.ts`),
            "fourTimesPinnedSymbol\n",
            "utf8",
          );
        }
        writeFileSync(
          join(repo, oversizePath),
          `${"x".repeat(256 * 1024)}uniquePinnedSymbol\n`,
          "utf8",
        );
      },
    });

    const facts = createProductionImpactFacts({ cwd: composition.root });
    expect(facts.diagnostics?.()).toBeUndefined();
    const pins = evaluateImpactPins({ workPaths: [{ path: sourcePath }], facts });
    const again = evaluateImpactPins({
      workPaths: [{ path: sourcePath }],
      facts: createProductionImpactFacts({ cwd: composition.root }),
    });
    expect(again).toEqual(pins);
    expect(pins).toEqual([...pins].sort(comparePinsByText));
    expect(new Set(pins.map((pin) => `${pin.sourcePath}\u0000${pin.path}`)).size).toBe(pins.length);
    const identifiers = new Set(pins.map((pin) => pin.identifier));
    expect(identifiers.has("uniquePinnedSymbol")).toBe(true);
    expect(identifiers.has("behaviour.property.literal")).toBe(true);
    expect(identifiers.has("thricePinnedSymbol")).toBe(true);
    expect(identifiers.has("fourTimesPinnedSymbol")).toBe(false);
    expect(identifiers.has("localOnlySymbol")).toBe(false);
    expect(identifiers.has("commentedPinnedSymbol")).toBe(false);
    expect(pins.filter((pin) => pin.identifier === "thricePinnedSymbol")).toHaveLength(3);
    for (const pin of pins) {
      expect(pin.sourcePath).toBe(sourcePath);
      expect(facts.referencesOf([pin.identifier]).length).toBeLessThanOrEqual(3);
    }

    const diagnostics = facts.diagnostics?.();
    expect(diagnostics).toBeDefined();
    if (diagnostics === undefined) return;
    expect(diagnostics.truncated).toBe(false);
    expect(diagnostics.skippedOversize).toContain(oversizePath);
    expect(diagnostics.scannedFiles).toBeGreaterThan(0);

    const boundedFacts = createProductionImpactFacts({
      cwd: composition.root,
      corpusFileCap: 2,
      corpusBytesCap: 16 * 1024,
    });
    evaluateImpactPins({ workPaths: [{ path: sourcePath }], facts: boundedFacts });
    const boundedDiagnostics = boundedFacts.diagnostics?.();
    expect(boundedDiagnostics?.truncated).toBe(true);
    if (boundedDiagnostics !== undefined) {
      expect(impactBoundsDetail(boundedDiagnostics, boundedFacts.corpusFileCap)).toContain(
        "2-file cap",
      );
    }
  }, 60_000);

  test("a declared source path over 256 KiB is scanned in full and its pin is refused at write time", async () => {
    const largeSource = `${"// padding line\n".repeat(20_000)}${impactProbeSource()}`;
    expect(largeSource.length).toBeGreaterThan(256 * 1024);
    const composition = await buildComposition({
      seed: (repo) => {
        seedPinningCorpus(repo);
        mkdirSync(join(repo, "packages/core/src/domain"), { recursive: true });
        writeFileSync(join(repo, IMPACT_PROBE_SOURCE), largeSource, "utf8");
      },
    });

    const facts = createProductionImpactFacts({ cwd: composition.root });
    expect(facts.sourceText(IMPACT_PROBE_SOURCE)).toBe(largeSource);
    expect(
      evaluateImpactPins({
        workPaths: [{ path: IMPACT_PROBE_SOURCE }],
        facts,
      }),
    ).toEqual([
      {
        sourcePath: IMPACT_PROBE_SOURCE,
        path: IMPACT_PROBE_DOC,
        identifier: IMPACT_PROBE_LITERAL,
      },
      {
        sourcePath: IMPACT_PROBE_SOURCE,
        path: IMPACT_PROBE_TEST,
        identifier: IMPACT_PROBE_SYMBOL,
      },
    ]);

    mkdirSync(join(composition.root, "tmp", "forms"), { recursive: true });
    const formPath = join(composition.root, "tmp/forms/large-source.yaml");
    writeFileSync(formPath, impactForm(), "utf8");
    const refused = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      formPath,
      "--role",
      "contract-author",
    ]);
    expect(refused.exitCode).not.toBe(0);
    const error = refused.envelope?.error as
      | { readonly code?: unknown; readonly summary?: unknown }
      | undefined;
    expect(error?.code).toBe("change.impact.undeclared");
    const refusalText = JSON.stringify(refused.envelope?.error ?? {});
    expect(refusalText).toContain(IMPACT_PROBE_SOURCE);
    expect(refusalText).toContain(IMPACT_PROBE_DOC);
    expect(refusalText).toContain(IMPACT_PROBE_LITERAL);
  }, 30_000);

  test("corpus truncation and oversized corpus skips are disclosed in the lint warning and preflight impact detail", async () => {
    const skippedPath = "tests/behaviour/impact-pin.test.ts";
    const composition = await buildComposition({
      seed: (repo) => {
        mkdirSync(join(repo, "packages/core/src/domain"), { recursive: true });
        writeFileSync(join(repo, IMPACT_PROBE_SOURCE), impactProbeSource(), "utf8");
        mkdirSync(join(repo, "tests/behaviour"), { recursive: true });
        writeFileSync(
          join(repo, skippedPath),
          `${"x".repeat(256 * 1024)}${IMPACT_PROBE_SYMBOL}\n`,
          "utf8",
        );
      },
    });
    const oversizedFacts = createProductionImpactFacts({ cwd: composition.root });
    expect(oversizedFacts.diagnostics?.()).toBeUndefined();
    expect(oversizedFacts.referencesOf([IMPACT_PROBE_SYMBOL])).toEqual([]);
    expect(oversizedFacts.diagnostics?.()).toEqual({
      scannedFiles: 0,
      truncated: false,
      skippedOversize: [skippedPath],
    });
    mkdirSync(join(composition.root, "tmp", "forms"), { recursive: true });
    const formPath = join(composition.root, "tmp/forms/oversize.yaml");
    writeFileSync(formPath, impactForm(), "utf8");
    const written = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      formPath,
      "--role",
      "contract-author",
    ]);
    expect(written.exitCode).toBe(0);

    const lint = await run(composition, ["lint", "change", REF]);
    const bounded = lintWarningsOf(lint).find(
      (warning) => warning.kind === "change.impact.bounded",
    );
    expect(bounded?.detail).toContain(skippedPath);

    const preflight = await run(composition, ["preflight", REF]);
    const impactCheck = preflightChecksOf(preflight).find((check) => check.id === "impact");
    expect(String(impactCheck?.detail)).toContain(skippedPath);
  }, 30_000);

  test("the production corpus truncates at 5000 files and discloses the truncation in lint and preflight", async () => {
    const composition = await buildComposition({
      seed: (repo) => {
        mkdirSync(join(repo, "packages/core/src/domain"), { recursive: true });
        writeFileSync(join(repo, IMPACT_PROBE_SOURCE), impactProbeSource(), "utf8");
        mkdirSync(join(repo, "tests/behaviour"), { recursive: true });
        for (let index = 0; index < 5000; index += 1) {
          writeFileSync(
            join(repo, "tests/behaviour", `a${String(index).padStart(4, "0")}.test.ts`),
            "export const filler = 1;\n",
            "utf8",
          );
        }
        writeFileSync(join(repo, IMPACT_PROBE_TEST), impactProbeTest(), "utf8");
      },
    });
    mkdirSync(join(composition.root, "tmp", "forms"), { recursive: true });
    const formPath = join(composition.root, "tmp/forms/capped.yaml");
    writeFileSync(formPath, impactForm(), "utf8");
    const written = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      formPath,
      "--role",
      "contract-author",
    ]);
    expect(written.exitCode).toBe(0);

    const lint = await run(composition, ["lint", "change", REF]);
    const bounded = lintWarningsOf(lint).find(
      (warning) => warning.kind === "change.impact.bounded",
    );
    expect(String(bounded?.detail)).toContain("truncated");

    const preflight = await run(composition, ["preflight", REF]);
    const impactCheck = preflightChecksOf(preflight).find((check) => check.id === "impact");
    expect(String(impactCheck?.detail)).toContain("truncated");
  }, 30_000);

  test("tokenization is cached once per composition and never rescans corpus text per command", async () => {
    const composition = await buildComposition({
      seed: (repo) => {
        mkdirSync(join(repo, "packages/core/src/domain"), { recursive: true });
        writeFileSync(join(repo, IMPACT_PROBE_SOURCE), impactProbeSource(), "utf8");
        mkdirSync(join(repo, "tests/behaviour"), { recursive: true });
        writeFileSync(join(repo, IMPACT_PROBE_TEST), impactProbeTest(), "utf8");
      },
    });
    mkdirSync(join(composition.root, "tmp", "forms"), { recursive: true });
    const refusedPath = join(composition.root, "tmp/forms/cache-refused.yaml");
    writeFileSync(refusedPath, impactForm(), "utf8");
    const refused = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      refusedPath,
      "--role",
      "contract-author",
    ]);
    expect(refused.exitCode).not.toBe(0);
    const refusedError = refused.envelope?.error as { readonly code?: unknown } | undefined;
    expect(refusedError?.code).toBe("change.impact.undeclared");

    // A pinning file written after the composition built its cached token map
    // is not scanned again by the same composition in write, lint or preflight.
    writeFileSync(
      join(composition.root, "tests/behaviour/impact-late.test.ts"),
      `export const latePin = ${IMPACT_PROBE_SYMBOL};\n`,
      "utf8",
    );
    const acceptedPath = join(composition.root, "tmp/forms/cache-accepted.yaml");
    writeFileSync(
      acceptedPath,
      impactForm({
        answers: [
          {
            path: IMPACT_PROBE_TEST,
            reason: "the test only asserts the existing symbol",
          },
        ],
      }),
      "utf8",
    );
    const accepted = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      acceptedPath,
      "--role",
      "contract-author",
    ]);
    expect(accepted.exitCode).toBe(0);
    expect(dataOf(accepted).revision).toBe(1);

    const lint = await run(composition, ["lint", "change", REF]);
    expect(lint.exitCode).toBe(0);
    const preflight = await run(composition, ["preflight", REF]);
    expect(preflight.exitCode).toBe(0);
  }, 30_000);

  test("the production index builder reads and tokenizes each corpus file once across many identifier lookups", async () => {
    const composition = await buildComposition({
      seed: (repo) => {
        seedPinningCorpus(repo);
        mkdirSync(join(repo, "packages/core/src/domain"), { recursive: true });
        writeFileSync(join(repo, IMPACT_PROBE_SOURCE), impactProbeSource(), "utf8");
      },
    });
    const reads = new Map<string, number>();
    let directoryReads = 0;
    let textReads = 0;
    const facts = createProductionImpactFacts({
      cwd: composition.root,
      fs: {
        readDirectory: (absolutePath) => {
          directoryReads += 1;
          return readdirSync(absolutePath, { withFileTypes: true });
        },
        readText: (absolutePath) => {
          textReads += 1;
          reads.set(absolutePath, (reads.get(absolutePath) ?? 0) + 1);
          return readFileSync(absolutePath, "utf8");
        },
      },
    });
    expect(facts.diagnostics?.()).toBeUndefined();
    expect(
      evaluateImpactPins({
        workPaths: [{ path: "packages/core/src/domain/absent-probe.ts" }],
        facts,
      }),
    ).toEqual([]);
    expect(directoryReads).toBe(0);
    expect(textReads).toBe(0);
    expect(facts.diagnostics?.()).toBeUndefined();
    const first = facts.referencesOf([IMPACT_PROBE_SYMBOL]);
    const second = facts.referencesOf([IMPACT_PROBE_SYMBOL, IMPACT_PROBE_LITERAL]);
    const third = facts.referencesOf([
      IMPACT_PROBE_SYMBOL,
      IMPACT_PROBE_LITERAL,
      "unrelatedIdentifier",
    ]);
    expect(first.length).toBeGreaterThan(0);
    expect(second.length).toBeGreaterThanOrEqual(first.length);
    expect(third).toEqual(second);
    const corpusFiles = [...reads.keys()].filter(
      (file) =>
        file.startsWith(`${join(composition.root, "tests")}/`) ||
        file.startsWith(`${join(composition.root, "doc")}/`),
    );
    expect(corpusFiles.length).toBeGreaterThan(0);
    expect(directoryReads).toBeGreaterThan(0);
    expect(textReads).toBeGreaterThan(0);
    for (const file of corpusFiles) expect(reads.get(file), file).toBe(1);
    expect(facts.diagnostics?.().scannedFiles).toBeGreaterThan(0);

    writeFileSync(
      join(composition.root, "tests/behaviour/impact-added-later.test.ts"),
      `export const latePin = ${IMPACT_PROBE_SYMBOL};\n`,
      "utf8",
    );
    expect(facts.referencesOf([IMPACT_PROBE_SYMBOL])).toEqual(first);
    for (const file of corpusFiles) expect(reads.get(file), file).toBe(1);
  }, 30_000);

  test("every committed pnpm-lock.yaml semver resolution is at least 7.8.6 with no moderate semver advisory accepted", () => {
    const root = process.cwd();
    const lockText = readFileSync(join(root, "pnpm-lock.yaml"), "utf8");
    const lock = parseYaml(lockText) as {
      readonly packages?: Readonly<Record<string, unknown>>;
      readonly snapshots?: Readonly<Record<string, unknown>>;
    };
    const snapshotKeys = [
      ...Object.keys(lock.packages ?? {}),
      ...Object.keys(lock.snapshots ?? {}),
    ].filter((key) => key.startsWith("semver@"));
    expect(snapshotKeys.length).toBeGreaterThan(0);
    const atLeast = (version: string): boolean => {
      const [major = 0, minor = 0, patch = 0] =
        version
          .split("-")[0]
          ?.split(".")
          .map((part) => Number.parseInt(part, 10)) ?? [];
      if (major !== 7) return major > 7;
      if (minor !== 8) return minor > 8;
      return patch >= 6;
    };
    for (const key of snapshotKeys) {
      const version = key.slice("semver@".length).replace(/\(.*\)$/u, "");
      expect(atLeast(version), key).toBe(true);
    }
    const references = [...lockText.matchAll(/^\s+semver:\s+([0-9]+\.[0-9]+\.[0-9]+)/gmu)].map(
      (match) => match[1] ?? "",
    );
    expect(references.length).toBeGreaterThan(0);
    for (const version of references) expect(atLeast(version), version).toBe(true);
    expect(lockText).not.toContain("semver@7.8.5");
    expect(lockText).not.toContain("semver: 7.8.5");

    const acceptedText = readFileSync(
      join(root, "scripts/checks/vulnerability-accepted.json"),
      "utf8",
    );
    const accepted = JSON.parse(acceptedText) as {
      readonly accepted?: readonly Record<string, unknown>[];
    };
    expect(acceptedText).not.toContain("semver");
    expect(acceptedText).not.toContain("GHSA-rfgr-cjwv-66j6");
    expect(
      (accepted.accepted ?? []).some((entry) =>
        Object.values(entry).some((value) => {
          const text = String(value);
          return text.includes("semver") || text.includes("GHSA-rfgr-cjwv-66j6");
        }),
      ),
    ).toBe(false);
    const gateSource = readFileSync(join(root, "scripts/checks/vulnerability-gate.ts"), "utf8");
    expect(gateSource).not.toContain("semver");
    expect(gateSource).not.toContain("GHSA-rfgr-cjwv-66j6");
  }, 30_000);

  test("write, lint and preflight share impactInputOf, impactPinDetail, impactBoundsDetail and one answer type", () => {
    const root = process.cwd();
    for (const seam of [
      "packages/core/src/domain/contract-write.ts",
      "packages/core/src/domain/lint-change.ts",
      "packages/core/src/domain/preflight.ts",
    ]) {
      const text = readFileSync(join(root, seam), "utf8");
      expect(text, seam).toContain("impactInputOf");
      expect(text, seam).toContain("impactPinDetail");
      expect(text, seam).not.toContain("is referenced by");
      expect(text, seam).not.toContain("workPaths:");
      expect(text, seam).not.toContain("impactAnswers");
      expect((text.match(/impactInputOf\(/gu) ?? []).length, seam).toBe(1);
      expect((text.match(/impactPinDetail\(/gu) ?? []).length, seam).toBe(1);
    }
    for (const seam of [
      "packages/core/src/domain/lint-change.ts",
      "packages/core/src/domain/preflight.ts",
    ]) {
      const text = readFileSync(join(root, seam), "utf8");
      expect(text, seam).toContain("impactBoundsDetail");
      expect((text.match(/impactBoundsDetail\(/gu) ?? []).length, seam).toBe(1);
      expect(text, seam).not.toContain("5000");
    }
    for (const indexFile of ["packages/core/src/domain/index.ts", "packages/core/src/index.ts"]) {
      expect(readFileSync(join(root, indexFile), "utf8"), indexFile).toContain(
        "impactBoundsDetail",
      );
    }
    expect(
      impactBoundsDetail(
        { scannedFiles: 10, truncated: true, skippedOversize: ["tests/big.json"] },
        777,
      ),
    ).toBe(
      "the impact corpus walk reached the 777-file cap and was truncated; oversized corpus files were skipped: tests/big.json",
    );
    expect(
      impactBoundsDetail({ scannedFiles: 10, truncated: false, skippedOversize: [] }, 777),
    ).toBe("");
    const impactSource = readFileSync(
      join(root, "packages/core/src/domain/impact-scan.ts"),
      "utf8",
    );
    expect(impactSource).toContain("export type ImpactAnswer = ContractImpactAnswer;");
    expect(impactSource).not.toContain("type ImpactAnswer = {");
    const contractTypes = readFileSync(
      join(root, "packages/core/src/contracts/contract.ts"),
      "utf8",
    );
    expect((contractTypes.match(/type ContractImpactAnswer\s*=/gu) ?? []).length).toBe(1);
  }, 30_000);
});

describe("GH-595 production preflight bounded per-check reuse", () => {
  test("reuses passing checks from the git-ignored bounded .local cache across lifecycle appends and re-runs after a working-tree edit", async () => {
    const composition = await buildComposition({
      seed: (repo) => {
        writeFileSync(join(repo, ".gitignore"), "doc/changes/**/.local/\ntmp/\n", "utf8");
      },
    });
    mkdirSync(join(composition.root, "tmp", "forms"), { recursive: true });
    const formPath = join(composition.root, "tmp/forms/form.yaml");
    writeFileSync(formPath, CONTRACT_FORM, "utf8");
    const written = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      formPath,
      "--role",
      "contract-author",
    ]);
    expect(written.exitCode, JSON.stringify(written.envelope)).toBe(0);
    const folderPath = join(composition.root, FOLDER);
    const contractPath = join(folderPath, `chg-${REF}-contract.yaml`);
    const eventsPath = join(folderPath, "events.jsonl");
    const cachePath = join(folderPath, ".local", "preflight-check-cache.json");
    const cacheRelative = `${FOLDER}/.local/preflight-check-cache.json`;
    const normalizeReport = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map(normalizeReport);
      if (typeof value === "object" && value !== null) {
        const result: Record<string, unknown> = {};
        for (const [key, entry] of Object.entries(value)) {
          if (key === "disposition" || key === "durationMs") continue;
          result[key] = normalizeReport(entry);
        }
        return result;
      }
      return value;
    };
    const reportOf = (outcome: { readonly envelope?: Record<string, unknown> }) => {
      const data = dataOf(outcome) as Record<string, unknown> | undefined;
      const detail = outcome.envelope?.detail as Record<string, unknown> | undefined;
      const source = data ?? (detail?.report as Record<string, unknown> | undefined) ?? {};
      const report = { ...source };
      delete report.gateOutcome;
      return report;
    };
    const checksOf = (outcome: { readonly envelope?: Record<string, unknown> }) =>
      reportOf(outcome).checks as readonly Record<string, unknown>[];
    const dispositionOf = (outcome: { readonly envelope?: Record<string, unknown> }) =>
      Object.fromEntries(checksOf(outcome).map((check) => [String(check.id), check.disposition]));
    const gateEvents = (): readonly Record<string, unknown>[] =>
      readFileSync(eventsPath, "utf8")
        .split("\n")
        .filter((line) => line.length > 0)
        .map((line) => JSON.parse(line) as Record<string, unknown>)
        .filter((entry) => entry.kind === "gate.outcome");
    const topEntries = (): readonly string[] =>
      readdirSync(folderPath, { withFileTypes: true })
        .map((entry) => entry.name)
        .filter((name) => name !== ".local")
        .sort();

    const beforeTop = topEntries();
    const first = await run(composition, ["preflight", REF]);
    expect(first.exitCode, JSON.stringify(first.envelope)).toBe(0);
    expect(reportOf(first).verdict).toBe("pass");
    expect(checksOf(first).every((check) => check.disposition === "re-run")).toBe(true);
    expect(topEntries()).toEqual(beforeTop);
    expect(existsSync(cachePath)).toBe(true);
    expect(statSync(cachePath).size).toBeLessThanOrEqual(65_536);
    const firstCache = JSON.parse(readFileSync(cachePath, "utf8")) as {
      readonly version?: unknown;
      readonly entries?: Record<string, string>;
    };
    expect(firstCache.version).toBe(1);
    expect(Object.keys(firstCache.entries ?? {}).length).toBeGreaterThan(0);
    expect(Object.keys(firstCache.entries ?? {}).length).toBeLessThanOrEqual(8);
    expect(git(composition.root, ["check-ignore", cacheRelative]).trim()).toBe(cacheRelative);
    expect(gateEvents().length).toBe(1);

    // 2. A second consecutive run after the recorded gate.outcome reuses the
    //    passing non-tracker checks, including commands with durationMs 0.
    const second = await run(composition, ["preflight", REF]);
    expect(second.exitCode, JSON.stringify(second.envelope)).toBe(0);
    const secondDispositions = dispositionOf(second);
    for (const id of [
      "citations",
      "versions",
      "commands",
      "literals",
      "gates",
      "obligations",
      "impact",
    ]) {
      expect(secondDispositions[id], id).toBe("reused");
    }
    expect(secondDispositions["typed-block"]).toBe("re-run");
    const secondCommands = reportOf(second).commands as readonly Record<string, unknown>[];
    expect(secondCommands.length).toBeGreaterThan(0);
    expect(secondCommands.every((command) => command.durationMs === 0)).toBe(true);
    expect(normalizeReport(reportOf(second))).toEqual(normalizeReport(reportOf(first)));

    // 2b. DEC-08: the warm report equals a fresh re-run at the same inputs
    //     including report.literals even with the populated cache file on
    //     disk, and the literal search reads nothing under the live change
    //     folder or .local scratch.
    const warmReport = normalizeReport(reportOf(second));
    const warmLiterals = reportOf(second).literals as readonly {
      readonly path?: unknown;
    }[];
    expect(Array.isArray(warmLiterals)).toBe(true);
    expect(warmLiterals.length).toBeGreaterThan(0);
    expect(
      warmLiterals.every((occurrence) => {
        const path = typeof occurrence.path === "string" ? occurrence.path : "";
        return !(path === FOLDER || path.startsWith(`${FOLDER}/`)) && !path.includes("/.local/");
      }),
    ).toBe(true);
    const populatedCache = readFileSync(cachePath, "utf8");
    expect(populatedCache).toContain("probe");
    const fingerprintBump = join(composition.root, "fingerprint-bump.txt");
    writeFileSync(fingerprintBump, "bump\n", "utf8");
    const fresh = await run(composition, ["preflight", REF]);
    expect(fresh.exitCode, JSON.stringify(fresh.envelope)).toBe(0);
    expect(existsSync(cachePath)).toBe(true);
    const freshReport = reportOf(fresh);
    expect(normalizeReport(freshReport)).toEqual(warmReport);
    expect(freshReport.literals).toEqual(warmLiterals);
    expect(JSON.stringify(freshReport)).not.toContain(".local/preflight-check-cache.json");
    rmSync(fingerprintBump, { force: true });
    writeFileSync(cachePath, populatedCache, "utf8");

    // 3. Tool-written change-folder lifecycle files are carved out of the
    //    commands hash and never bust commands reuse.
    writeFileSync(join(folderPath, `chg-${REF}-open-items.yaml`), "openItems: []\n", "utf8");
    writeFileSync(
      join(folderPath, `chg-${REF}-handovers.yaml`),
      "schemaVersion: change.handover.v1\nhandovers: []\n",
      "utf8",
    );
    mkdirSync(join(folderPath, "candidates"), { recursive: true });
    writeFileSync(join(folderPath, "candidates/c1.yaml"), "id: CAND-01\n", "utf8");
    mkdirSync(join(folderPath, "readiness-review"), { recursive: true });
    writeFileSync(join(folderPath, "readiness-review/round.md"), "# readiness\n", "utf8");
    mkdirSync(join(folderPath, "code-review"), { recursive: true });
    writeFileSync(join(folderPath, "code-review/notes.md"), "# code review\n", "utf8");
    writeFileSync(join(folderPath, "readiness-iter-1.md"), "# readiness iteration\n", "utf8");
    const afterLifecycle = await run(composition, ["preflight", REF]);
    expect(afterLifecycle.exitCode, JSON.stringify(afterLifecycle.envelope)).toBe(0);
    expect(dispositionOf(afterLifecycle).commands).toBe("reused");

    // 4. A contract revision that changes only the cited path appends
    //    contract.written; commands stay reusable while citations re-runs.
    const reviseForm = join(composition.root, "tmp/forms/revise-fact.yaml");
    writeFileSync(
      reviseForm,
      [
        'section: "facts"',
        "item:",
        '  statement: "the delivery profile declares seats"',
        "  check:",
        '    kind: "read"',
        '    target: ".jaiship/config.yaml#provider.profiles.profiles.delivery"',
        '    observed: "the seats resolve"',
        "",
      ].join("\n"),
      "utf8",
    );
    const headBeforeRevise = git(composition.root, ["rev-parse", "HEAD"]).trim();
    const revised = await run(composition, [
      "contract",
      "revise",
      REF,
      "--id",
      "VFACT-01",
      "--reason",
      "change only the cited path",
      "--from-file",
      reviseForm,
      "--role",
      "contract-author",
    ]);
    expect(revised.exitCode, JSON.stringify(revised.envelope)).toBe(0);
    const revisedHead = git(composition.root, ["rev-parse", "HEAD"]).trim();
    expect(revisedHead).not.toBe(headBeforeRevise);
    expect(readFileSync(eventsPath, "utf8")).toContain('"kind":"contract.written"');
    const contractAfterRevise = readFileSync(contractPath, "utf8");
    const afterRevise = await run(composition, ["preflight", REF]);
    expect(afterRevise.exitCode, JSON.stringify(afterRevise.envelope)).toBe(0);
    const reviseDispositions = dispositionOf(afterRevise);
    expect(reviseDispositions.citations).toBe("re-run");
    for (const id of ["versions", "commands", "literals", "gates", "obligations", "impact"]) {
      expect(reviseDispositions[id], id).toBe("reused");
    }
    expect(reviseDispositions["typed-block"]).toBe("re-run");

    // 5. Another run after the recorded gate.outcome still reuses commands.
    const afterReviseAgain = await run(composition, ["preflight", REF]);
    expect(afterReviseAgain.exitCode, JSON.stringify(afterReviseAgain.envelope)).toBe(0);
    expect(dispositionOf(afterReviseAgain).commands).toBe("reused");
    expect(reportOf(afterReviseAgain).verdict).toBe("pass");

    // 6. An uncommitted working-tree edit at the same HEAD re-runs affected
    //    checks and records red then green.
    const configPath = join(composition.root, ".jaiship/config.yaml");
    const configBytes = readFileSync(configPath, "utf8");
    const gatesBeforeRed = gateEvents().length;
    writeFileSync(configPath, "commandPolicy:\n  allow:\n    - [git, diff]\n", "utf8");
    const red = await run(composition, ["preflight", REF]);
    expect(red.exitCode).toBe(1);
    expect(dispositionOf(red).citations).toBe("re-run");
    const redEvents = gateEvents();
    expect(redEvents.length).toBe(gatesBeforeRed + 1);
    expect(
      ((redEvents[redEvents.length - 1]?.payload ?? {}) as { readonly headSha?: unknown }).headSha,
    ).toBe(revisedHead);
    expect(git(composition.root, ["rev-parse", "HEAD"]).trim()).toBe(revisedHead);

    writeFileSync(configPath, configBytes, "utf8");
    const greenAgain = await run(composition, ["preflight", REF]);
    expect(greenAgain.exitCode, JSON.stringify(greenAgain.envelope)).toBe(0);
    const greenEvents = gateEvents();
    expect(greenEvents.length).toBe(redEvents.length + 1);
    expect(
      ((greenEvents[greenEvents.length - 1]?.payload ?? {}) as { readonly headSha?: unknown })
        .headSha,
    ).toBe(revisedHead);
    expect(git(composition.root, ["rev-parse", "HEAD"]).trim()).toBe(revisedHead);

    // 7. The cache stays bounded at the declared path, git-ignored, and no
    //    preflight run writes a contract, finding or capsule artifact.
    expect(statSync(cachePath).size).toBeLessThanOrEqual(65_536);
    const finalCache = JSON.parse(readFileSync(cachePath, "utf8")) as {
      readonly entries?: Record<string, string>;
    };
    expect(Object.keys(finalCache.entries ?? {}).length).toBeLessThanOrEqual(8);
    expect(git(composition.root, ["check-ignore", cacheRelative]).trim()).toBe(cacheRelative);
    expect(readFileSync(contractPath, "utf8")).toBe(contractAfterRevise);
    expect(existsSync(join(folderPath, `chg-${REF}-findings.yaml`))).toBe(false);
    const eventKinds = readFileSync(eventsPath, "utf8")
      .split("\n")
      .filter((line) => line.length > 0)
      .map((line) => (JSON.parse(line) as { readonly kind?: unknown }).kind);
    expect(eventKinds).toContain("contract.written");
    expect(eventKinds).toContain("gate.outcome");
    expect(eventKinds).not.toContain("review.verdict");
    expect(eventKinds.filter((kind) => kind === "contract.written").length).toBe(2);
  }, 180_000);
});

describe("GH-595 production command-envelope concurrency cap (TC-08)", () => {
  const capContractForm = (barrierPath: string): string =>
    [
      'schemaVersion: "change.contract.v1"',
      `changeRef: "${REF}"`,
      "revision: 1",
      'generatedBy: "contract set@0.1.0"',
      'title: "the composed concurrency probe"',
      'kind: "feature"',
      'changeType: "feat"',
      "deliveryRequest:",
      `  title: "feat(${REF}): the composed concurrency probe"`,
      '  description: "The composed probe lands with one declared delivery request."',
      `milestone: "${MILESTONE}"`,
      "goal:",
      '  statement: "the composed concurrency probe"',
      "  docs: none",
      "  scope:",
      '    in: ["the probe"]',
      "  nonGoals: []",
      "criteria:",
      '  - {id: "AC-01", type: "example", statement: "the probe runs"}',
      "facts:",
      '  - {id: "VFACT-01", statement: "the delivery profile declares seats",',
      '     check: {kind: "read", target: ".jaiship/config.yaml#provider.profiles.profiles.delivery.seats", observed: "the seats resolve"}}',
      "decisions: {taken: [], openQuestions: []}",
      "proofs:",
      "  obligations:",
      '    - {id: "PROOF-01", criterion: "AC-01", establishes: "the probe runs", observable: "the test result",',
      '       predicate: "it exits zero", method: "test", notProven: "an unrun probe", test: "TC-01",',
      '       expectedOnBase: "red", requiredForMerge: true}',
      "  tests:",
      '    - {id: "TC-01", path: "tests/behaviour/probe.test.ts", case: "the probe runs"}',
      "work:",
      "  commands:",
      `    - {name: "barrier", spec: {argv: [${JSON.stringify(process.execPath)}, ${JSON.stringify(barrierPath)}], cwd: ".", origin: "author", expect: {exit: 0}}}`,
      "  phases:",
      '    - {id: "PH-01", title: "Deliver the probe", goal: "the probe lands",',
      '       criteria: ["AC-01"], paths: ["packages/core/src/domain/probe.ts"], dependsOn: [],',
      '       verify: [{cite: "barrier"}, {cite: "barrier"}],',
      '       steps: [{id: "PH-01-S01", action: "Write the probe", verify: [{gate: "pnpm check"}]}],',
      "       handover: {required: false, nextInputs: []}}",
      "flags: {active: [], removed: [], risks: []}",
      "",
    ].join("\n");

  const barrierScript = (barrierDir: string): string =>
    [
      'import { mkdirSync, readdirSync, writeFileSync } from "node:fs";',
      `const dir = ${JSON.stringify(barrierDir)};`,
      "mkdirSync(dir, { recursive: true });",
      'writeFileSync(dir + "/" + String(process.pid) + ".started", "started\\n");',
      "const deadline = Date.now() + 10_000;",
      "while (Date.now() < deadline) {",
      '  const started = readdirSync(dir).filter((name) => name.endsWith(".started")).length;',
      "  if (started >= 3) process.exit(0);",
      "  Bun.sleepSync(10);",
      "}",
      "process.exit(1);",
      "",
    ].join("\n");

  const capConfig = (cap: string, barrierPath?: string): string =>
    [
      "commandPolicy:",
      "  allow:",
      "    - [git, diff]",
      ...(barrierPath === undefined
        ? []
        : [`    - [${JSON.stringify(process.execPath)}, ${JSON.stringify(barrierPath)}]`]),
      "verify:",
      `  preflight-max-concurrent-commands: ${cap}`,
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

  const issueTransport = (): ProviderTransport =>
    ({
      send: async (request: { readonly url: string }) => {
        if (request.url.endsWith("/issues/900")) {
          return {
            status: 200,
            body: {
              number: 900,
              title: "the composed concurrency probe",
              state: "open",
              milestone: { title: MILESTONE },
            },
          };
        }
        if (request.url.includes("/issues/900/comments")) {
          return { status: 200, body: [] };
        }
        throw new Error(`unfixtured provider request ${request.url}`);
      },
    }) as ProviderTransport;

  test("a declared cap 3 reaches the production runtime and admits three concurrent cited commands", async () => {
    const composition = await buildComposition({
      seed: (repo) => {
        const barrierPath = join(repo, "scripts/checks/barrier.ts");
        const config = capConfig("3", barrierPath);
        writeFileSync(join(repo, ".gitignore"), "doc/changes/**/.local/\ntmp/\n", "utf8");
        writeFileSync(join(repo, ".jaiship/config.yaml"), config, "utf8");
        mkdirSync(join(repo, ".example-product"), { recursive: true });
        writeFileSync(join(repo, ".example-product/config.yaml"), config, "utf8");
        mkdirSync(join(repo, "scripts/checks"), { recursive: true });
        writeFileSync(barrierPath, barrierScript(join(repo, "tmp", "barrier")), "utf8");
      },
    });
    mkdirSync(join(composition.root, "tmp", "forms"), { recursive: true });
    const formPath = join(composition.root, "tmp/forms/cap.yaml");
    writeFileSync(
      formPath,
      capContractForm(join(composition.root, "scripts/checks/barrier.ts")),
      "utf8",
    );
    const written = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      formPath,
      "--role",
      "contract-author",
    ]);
    expect(written.exitCode, JSON.stringify(written.envelope)).toBe(0);
    const preflight = await run(composition, ["preflight", REF]);
    expect(preflight.exitCode, JSON.stringify(preflight.envelope)).toBe(0);
    const report = dataOf(preflight);
    expect(report.verdict).toBe("pass");
    const commands = report.commands as readonly {
      readonly argv?: readonly string[];
      readonly outcome?: string;
      readonly exitCode?: number;
    }[];
    expect(commands).toHaveLength(3);
    expect(commands.every((command) => command.outcome === "ran" && command.exitCode === 0)).toBe(
      true,
    );
    const checks = report.checks as readonly {
      readonly id?: string;
      readonly status?: string;
      readonly checked?: number;
    }[];
    expect(checks.find((check) => check.id === "commands")).toMatchObject({
      status: "pass",
      checked: 3,
    });
  }, 120_000);

  test("invalid declared numeric caps 0, -1 and 2.5 are refused config.value.invalid at the envelope with zero checks and a non-admitting gate.outcome", async () => {
    for (const cap of ["0", "-1", "2.5"]) {
      const composition = await buildComposition({
        transport: issueTransport(),
        seed: (repo) => {
          const config = capConfig(cap);
          writeFileSync(join(repo, ".jaiship/config.yaml"), config, "utf8");
          mkdirSync(join(repo, ".example-product"), { recursive: true });
          writeFileSync(join(repo, ".example-product/config.yaml"), config, "utf8");
        },
      });
      mkdirSync(join(composition.root, "tmp", "forms"), { recursive: true });
      const formPath = join(composition.root, "tmp/forms/form.yaml");
      writeFileSync(formPath, CONTRACT_FORM, "utf8");
      const written = await run(composition, [
        "contract",
        "set",
        REF,
        "--from-file",
        formPath,
        "--role",
        "contract-author",
      ]);
      expect(written.exitCode, JSON.stringify(written.envelope)).toBe(0);
      const eventsPath = join(composition.root, FOLDER, "events.jsonl");
      // Bring the folded state to `preflight` so the workflow read surfaces the
      // delivery-conversion fact `preflightPassed` beside the recorded gate.
      const seededLines = readFileSync(eventsPath, "utf8")
        .split("\n")
        .filter((line) => line.length > 0)
        .map((line) => JSON.parse(line) as { readonly sequence?: number });
      const lastSequence = seededLines.reduce(
        (max, entry) => Math.max(max, typeof entry.sequence === "number" ? entry.sequence : 0),
        0,
      );
      const transition = (sequence: number, state: string): string =>
        `${JSON.stringify({
          schemaId: "delivery.capsule.event.v3",
          sequence,
          eventKey: `seed-${state}-${sequence}`,
          workItemRef: REF,
          runId: "seed",
          kind: "phase.transition",
          writer: "phase",
          occurredAt: "2026-12-19T10:00:00.000Z",
          payload: { phaseId: state, operation: "complete", outcome: "landed" },
        })}\n`;
      appendFileSync(
        eventsPath,
        `${transition(lastSequence + 1, "intake")}${transition(lastSequence + 2, "contract")}`,
        "utf8",
      );
      const preflight = await run(composition, ["preflight", REF]);
      expect(preflight.exitCode, `cap ${cap}`).toBe(1);
      const error = errorOfEnvelope(preflight.envelope);
      expect(error.code, `cap ${cap}`).toBe("config.value.invalid");
      expect(error.code).not.toBe("fallback.internal");
      expect(error.category).toBe("user");
      expect(error.retryable).toBe(false);
      expect(error.consequence).toBe("not_landed");
      const detail = preflight.envelope?.detail as Record<string, unknown> | undefined;
      expect(detail?.field).toBe("verify.preflight-max-concurrent-commands");
      const report = detail?.report as Record<string, unknown> | undefined;
      expect(report?.verdict).toBe("fail");
      const checks = report?.checks as readonly {
        readonly status?: unknown;
        readonly checked?: unknown;
      }[];
      expect(checks).toHaveLength(8);
      expect(checks.every((check) => check.status === "skipped" && check.checked === 0)).toBe(true);
      expect(report?.commands).toEqual([]);
      expect(report?.commandCounts).toEqual({ ran: 0, failed: 0, refused: 0 });
      const events = readFileSync(eventsPath, "utf8")
        .split("\n")
        .filter((line) => line.length > 0)
        .map((line) => JSON.parse(line) as Record<string, unknown>);
      const gateEvents = events.filter((entry) => entry.kind === "gate.outcome");
      expect(gateEvents, `cap ${cap}`).toHaveLength(1);
      const gatePayload = gateEvents[0]?.payload as {
        readonly gateSet?: unknown;
        readonly headSha?: unknown;
        readonly gates?: readonly {
          readonly gateId?: unknown;
          readonly verdict?: unknown;
          readonly reason?: unknown;
        }[];
      };
      expect(Object.keys(gatePayload).sort()).toEqual(["gateSet", "gates", "headSha"]);
      expect(gatePayload.gateSet).toBe("change.preflight.v1");
      expect(gatePayload.gates).toHaveLength(8);
      expect(
        gatePayload.gates?.every(
          (gate) => gate.verdict === "error" && gate.reason === "config.value.invalid",
        ),
      ).toBe(true);
      const parsed = parseCapsuleEvents(readFileSync(eventsPath, "utf8"));
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        const admission = recordedAdmissionDecision({ changeRef: REF, events: parsed.events });
        expect(admission.ok, `cap ${cap}`).toBe(false);
        if (!admission.ok) {
          expect(admission.detail).toContain("config.value.invalid");
          expect(admission.detail).toContain(`jaiship preflight ${REF}`);
        }
        const status = await run(composition, ["workflow", "status", REF]);
        expect(status.exitCode, JSON.stringify(status.envelope)).toBe(0);
        const facts = dataOf(status).facts as readonly {
          readonly id?: string;
          readonly met?: boolean;
        }[];
        const preflightFact = facts.find((fact) => fact.id === "preflightPassed");
        expect(preflightFact?.met, `cap ${cap}`).toBe(false);
      }
    }
  }, 240_000);
});

describe("GH-669 production preflight bounds a cited command by its declared timeoutMs and re-runs on timeoutMs-only revision", () => {
  const sleepConfig = (): string =>
    `${CONFIG.trimEnd()}\n`.replace("    - [git, diff]\n", "    - [git, diff]\n    - [sleep]\n");
  const formWithTimeout = (slowTimeoutMs: number): string =>
    CONTRACT_FORM.replace(
      '       verify: [{argv: ["git", "diff", "--check"], cwd: ".", origin: "author"}],',
      `       verify: [{argv: ["sleep", "0.2"], cwd: ".", origin: "author", expect: {exit: 0}, timeoutMs: ${String(slowTimeoutMs)}}, {argv: ["sleep", "0.01"], cwd: ".", origin: "author", expect: {exit: 0}}],`,
    );
  const reportOf = (outcome: { readonly envelope?: Record<string, unknown> }) => {
    const data = dataOf(outcome) as Record<string, unknown> | undefined;
    const detail = outcome.envelope?.detail as Record<string, unknown> | undefined;
    return data ?? (detail?.report as Record<string, unknown> | undefined) ?? {};
  };
  const checksOf = (outcome: { readonly envelope?: Record<string, unknown> }) =>
    reportOf(outcome).checks as readonly Record<string, unknown>[];

  test("GH-669 production preflight enforces the declared bound, keeps the default and re-runs the commands check when only timeoutMs changes", async () => {
    const composition = await buildComposition({
      seed: (repo) => {
        writeFileSync(join(repo, ".jaiship/config.yaml"), sleepConfig(), "utf8");
      },
    });
    const configPath = join(composition.root, ".jaiship/config.yaml");
    const configBefore = readFileSync(configPath, "utf8");
    mkdirSync(join(composition.root, "tmp", "forms"), { recursive: true });
    const passingForm = join(composition.root, "tmp/forms/gh669-passing.yaml");
    writeFileSync(passingForm, formWithTimeout(1200), "utf8");
    const written = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      passingForm,
      "--role",
      "contract-author",
    ]);
    expect(written.exitCode, JSON.stringify(written.envelope)).toBe(0);

    // 1. The declared timeoutMs passes at 1200 ms while the undeclared sleep
    //    command passes under the 120000 ms default; the commands check caches.
    const first = await run(composition, ["preflight", REF]);
    expect(first.exitCode, JSON.stringify(first.envelope)).toBe(0);
    const firstCommandsCheck = checksOf(first).find((check) => check.id === "commands");
    expect(firstCommandsCheck?.status).toBe("pass");
    expect(firstCommandsCheck?.disposition).toBe("re-run");
    const firstCommandRecords = (reportOf(first).commands ?? []) as readonly Record<
      string,
      unknown
    >[];
    expect(firstCommandRecords.length).toBeGreaterThanOrEqual(2);
    expect(firstCommandRecords.every((record) => record.cwd === ".")).toBe(true);
    expect(firstCommandRecords.every((record) => record.origin === "author")).toBe(true);
    expect(firstCommandRecords.every((record) => record.outcome === "ran")).toBe(true);

    // 2. Revising only the stored command's timeoutMs bumps the contract
    //    revision and changes the commands cache key.
    const steepForm = join(composition.root, "tmp/forms/gh669-steep.yaml");
    writeFileSync(steepForm, formWithTimeout(50), "utf8");
    const revised = await run(composition, [
      "contract",
      "set",
      REF,
      "--from-file",
      steepForm,
      "--role",
      "contract-author",
    ]);
    expect(revised.exitCode, JSON.stringify(revised.envelope)).toBe(0);
    const storedContract = readFileSync(
      join(composition.root, FOLDER, `chg-${REF}-contract.yaml`),
      "utf8",
    );
    expect(storedContract).toContain("timeoutMs: 50");
    expect(storedContract).toContain("sleep");

    const bounded = await run(composition, ["preflight", REF]);
    expect(bounded.exitCode).toBe(1);
    const boundedCommandsCheck = checksOf(bounded).find((check) => check.id === "commands");
    expect(boundedCommandsCheck?.disposition).toBe("re-run");
    const boundedRecords = (reportOf(bounded).commands ?? []) as readonly Record<string, unknown>[];
    const slowRecords = boundedRecords.filter((record) => {
      const argv = record.argv as readonly string[] | undefined;
      return argv?.[0] === "sleep" && argv[1] === "0.2";
    });
    const quickRecords = boundedRecords.filter((record) => {
      const argv = record.argv as readonly string[] | undefined;
      return argv?.[0] === "sleep" && argv[1] === "0.01";
    });
    expect(slowRecords.length).toBe(2);
    expect(quickRecords.length).toBe(2);
    for (const record of slowRecords) {
      expect(record.outcome).toBe("failed");
      expect(String(record.result)).toContain("timed out");
    }
    for (const record of quickRecords) {
      expect(record.outcome).toBe("ran");
      expect(record.exitCode).toBe(0);
    }
    expect(readFileSync(configPath, "utf8")).toBe(configBefore);
  }, 60_000);
});
