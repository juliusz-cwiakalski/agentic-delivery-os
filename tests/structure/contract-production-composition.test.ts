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
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { parse as parseYaml } from "yaml";
import { evaluateImpactPins, impactPinDetail } from "@delivery-os/core";
import {
  type BrandIdentity,
  CAPSULE_MAX_EVENT_PAYLOAD_BYTES,
  CONTRACT_MAX_BYTES,
  ERROR_TABLE,
  type ErrorTableEntry,
} from "@delivery-os/core/contracts";
import type { ProviderTransport } from "../../packages/adapters/src/io/provider-transport";
import type { CommandProgram } from "../../packages/cli/src/index";
import { runCli } from "../../packages/cli/src/index";
import {
  createProductionComposer,
  createProductionImpactFacts,
} from "../../packages/cli/src/production";
import { createRepository, git } from "../fixtures/projects/temp-repos";
import { bufferSink, SYNTHETIC_BRAND } from "../golden/helpers";

const REF = "GH-900";
const BRANCH = "feat/GH-900/contract-probe";
const MILESTONE = "M4: test milestone";
const FOLDER = `doc/changes/2026-12/2026-12-04--${REF}--contract-probe`;

let root: string | undefined;
const SAVED_ENVIRONMENT = {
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
  });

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
  });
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
  });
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
  });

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
  });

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
      "pm",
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
  });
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
  });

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
  });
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
  });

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
  });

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
  });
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
  });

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
  });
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
  });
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
  });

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
  });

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
  });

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
  });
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
  });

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
  });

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
  });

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
  });
});


const GH544_SOURCE_PATHS = [
  "packages/core/src/domain/impact-scan.ts",
  "packages/core/src/contracts/contract.ts",
  "packages/core/src/contracts/index.ts",
  "packages/core/src/domain/contract-document.ts",
  "packages/core/src/domain/contract-compact-form.ts",
  "packages/core/src/domain/index.ts",
  "packages/core/src/index.ts",
  "packages/cli/src/output/contract-text.ts",
  "schemas/contract.schema.json",
  "packages/core/src/contracts/error-table.ts",
  "packages/core/src/domain/contract-write.ts",
  "packages/core/src/domain/lint-change.ts",
  "packages/core/src/domain/preflight.ts",
  "packages/cli/src/production.ts",
] as const;

const GH544_CONTRACT_PATH =
  "doc/changes/2026-12/2026-12-15--GH-544--contract-write-time-impact-scan/chg-GH-544-contract.yaml";

const gh544Declarations = (): readonly string[] => {
  const parsed = parseYaml(readFileSync(join(process.cwd(), GH544_CONTRACT_PATH), "utf8")) as {
    readonly work?: {
      readonly phases?: readonly {
        readonly paths?: readonly unknown[];
        readonly steps?: readonly { readonly paths?: readonly unknown[] }[];
      }[];
    };
    readonly proofs?: { readonly tests?: readonly { readonly path?: unknown }[] };
    readonly goal?: { readonly docs?: readonly unknown[] | "none" };
  };
  const declarations = new Set<string>();
  const addEntry = (entry: unknown): void => {
    if (typeof entry === "string") {
      declarations.add(entry);
      return;
    }
    if (typeof entry === "object" && entry !== null && "path" in entry) {
      const path = (entry as { readonly path?: unknown }).path;
      if (typeof path === "string") declarations.add(path);
    }
  };
  for (const phase of parsed.work?.phases ?? []) {
    for (const entry of phase.paths ?? []) addEntry(entry);
    for (const step of phase.steps ?? []) {
      for (const entry of step.paths ?? []) addEntry(entry);
    }
  }
  for (const test of parsed.proofs?.tests ?? []) addEntry(test.path);
  if (Array.isArray(parsed.goal?.docs)) {
    for (const doc of parsed.goal.docs) addEntry(doc);
  }
  return [...declarations].sort();
};

const copyIncludedCorpus = (repo: string): void => {
  const copyTree = (relative: string): void => {
    const source = join(process.cwd(), relative);
    if (!existsSync(source)) return;
    for (const entry of readdirSync(source, { withFileTypes: true })) {
      const child = `${relative}/${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || entry.name === "dist" || entry.name === ".git") {
          continue;
        }
        if (
          child === "doc/changes" ||
          child === "doc/decisions" ||
          child === "doc/inception"
        ) {
          continue;
        }
        if (
          child.startsWith("doc/planning/") &&
          child !== "doc/planning/oss-tooling" &&
          !child.startsWith("doc/planning/oss-tooling/")
        ) {
          continue;
        }
        copyTree(child);
        continue;
      }
      if (!entry.isFile()) continue;
      mkdirSync(dirname(join(repo, child)), { recursive: true });
      copyFileSync(source + `/${entry.name}`, join(repo, child));
    }
  };
  copyTree("tests");
  copyTree("doc");
};

const copyRepoFiles = (repo: string, paths: readonly string[]): void => {
  for (const path of paths) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    copyFileSync(join(process.cwd(), path), join(repo, path));
  }
};

const realisticImpactForm = (declaredPaths: readonly string[]): string =>
  impactForm({ paths: declaredPaths });

const parsePinDetail = (
  detail: unknown,
): { readonly sourcePath: string; readonly path: string; readonly identifier: string } => {
  const text = String(detail);
  const match =
    /^the declared source path (.+) is referenced by (.+) through identifier (.+)$/u.exec(text);
  if (match === null) throw new Error(`unexpected impact detail: ${text}`);
  return { sourcePath: match[1] ?? "", path: match[2] ?? "", identifier: match[3] ?? "" };
};

const comparePinsByText = (
  left: { readonly sourcePath: string; readonly path: string; readonly identifier: string },
  right: { readonly sourcePath: string; readonly path: string; readonly identifier: string },
): number =>
  (left.sourcePath < right.sourcePath ? -1 : left.sourcePath > right.sourcePath ? 1 : 0) ||
  (left.path < right.path ? -1 : left.path > right.path ? 1 : 0) ||
  (left.identifier < right.identifier ? -1 : left.identifier > right.identifier ? 1 : 0);

const lintWarningsOf = (
  outcome: { readonly envelope?: Record<string, unknown> },
): readonly { readonly kind?: unknown; readonly detail?: unknown }[] => {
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

const preflightChecksOf = (
  outcome: { readonly envelope?: Record<string, unknown> },
): readonly { readonly id?: unknown; readonly status?: unknown; readonly detail?: unknown }[] => {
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
  test("the composed scan over this repository corpus yields exactly 44 pins across the fourteen declared source paths with at most 17 per path", async () => {
    const declarations = gh544Declarations();
    for (const sourcePath of GH544_SOURCE_PATHS) {
      expect(declarations).toContain(sourcePath);
    }
    const composition = await buildComposition();
    copyIncludedCorpus(composition.root);
    copyRepoFiles(composition.root, declarations);
    const contractPath = join(composition.root, FOLDER, `chg-${REF}-contract.yaml`);
    writeFileSync(contractPath, realisticImpactForm(declarations), "utf8");

    const preflight = await run(composition, ["preflight", REF]);
    expect(preflight.exitCode).toBe(1);
    const error = preflight.envelope?.error as { readonly code?: unknown } | undefined;
    expect(error?.code).toBe("change.impact.undeclared");
    const detail = preflight.envelope?.detail as
      | {
          readonly report?: {
            readonly checks?: readonly {
              readonly id?: unknown;
              readonly status?: unknown;
              readonly misses?: readonly {
                readonly field?: unknown;
                readonly detail?: unknown;
              }[];
            }[];
          };
        }
      | undefined;
    const impactCheck = detail?.report?.checks?.find((check) => check.id === "impact");
    expect(impactCheck).toMatchObject({ id: "impact", status: "miss" });
    const misses = impactCheck?.misses ?? [];
    expect(misses.length).toBeGreaterThan(0);
    expect(misses.length).toBeLessThanOrEqual(20);
    for (const miss of misses) {
      const pin = parsePinDetail(miss.detail);
      expect(miss.field).toBe(pin.path);
      expect(String(miss.detail)).toBe(impactPinDetail(pin));
    }

    // The composed production facts builder scans the realistic corpus; its
    // diagnostics disclose the scanned count and the two oversized fixtures.
    const facts = createProductionImpactFacts({ cwd: composition.root });
    expect(facts.diagnostics?.()).toEqual({
      scannedFiles: 3920,
      truncated: false,
      skippedOversize: [
        "tests/fixtures/verify-gates/suite-map/parity-baseline.json",
        "tests/fixtures/verify-gates/workflows/over-bytes.yml",
      ],
    });
    const pins = evaluateImpactPins({
      workPaths: declarations.map((path) => ({ path })),
      facts,
    });
    expect(pins).toHaveLength(44);
    expect(pins).toEqual([...pins].sort(comparePinsByText));
    expect(new Set(pins.map((pin) => `${pin.sourcePath}\u0000${pin.path}`)).size).toBe(44);

    const perSource = new Map<string, number>();
    const exportedPattern = /^[A-Za-z_$][A-Za-z0-9_$]*$/u;
    const contractualPattern =
      /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*(?:\.[a-z][a-z0-9]*(?:-[a-z0-9]+)*){2,}$/u;
    for (const pin of pins) {
      expect(GH544_SOURCE_PATHS).toContain(pin.sourcePath);
      expect(
        exportedPattern.test(pin.identifier) || contractualPattern.test(pin.identifier),
        pin.identifier,
      ).toBe(true);
      expect(impactPinDetail(pin)).toBe(
        `the declared source path ${pin.sourcePath} is referenced by ${pin.path} through identifier ${pin.identifier}`,
      );
      perSource.set(pin.sourcePath, (perSource.get(pin.sourcePath) ?? 0) + 1);
    }
    const perSourceCounts = [...perSource.values()];
    expect(Math.max(...perSourceCounts)).toBeLessThanOrEqual(17);
    expect(perSourceCounts.reduce((total, count) => total + count, 0)).toBe(44);

    const identifiers = new Set(pins.map((pin) => pin.identifier));
    for (const forbidden of ["expect", "changeRef", "base", "gate", "bytes", "accepted", "body"]) {
      expect(identifiers.has(forbidden), forbidden).toBe(false);
    }
    for (const identifier of identifiers) {
      expect(facts.referencesOf([identifier]).length, identifier).toBeLessThanOrEqual(3);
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
  });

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
    expect(createProductionImpactFacts({ cwd: composition.root }).diagnostics?.()).toEqual({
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
  });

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
  });

  test("the production index builder reads and tokenizes each corpus file once across many identifier lookups", async () => {
    const composition = await buildComposition({
      seed: (repo) => {
        seedPinningCorpus(repo);
        mkdirSync(join(repo, "packages/core/src/domain"), { recursive: true });
        writeFileSync(join(repo, IMPACT_PROBE_SOURCE), impactProbeSource(), "utf8");
      },
    });
    const reads = new Map<string, number>();
    const facts = createProductionImpactFacts({
      cwd: composition.root,
      fs: {
        readText: (absolutePath) => {
          reads.set(absolutePath, (reads.get(absolutePath) ?? 0) + 1);
          return readFileSync(absolutePath, "utf8");
        },
      },
    });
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
    for (const file of corpusFiles) expect(reads.get(file), file).toBe(1);
    expect(facts.diagnostics?.().scannedFiles).toBeGreaterThan(0);

    writeFileSync(
      join(composition.root, "tests/behaviour/impact-added-later.test.ts"),
      `export const latePin = ${IMPACT_PROBE_SYMBOL};\n`,
      "utf8",
    );
    expect(facts.referencesOf([IMPACT_PROBE_SYMBOL])).toEqual(first);
    for (const file of corpusFiles) expect(reads.get(file), file).toBe(1);
  });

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
      const [major = 0, minor = 0, patch = 0] = version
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

    const accepted = JSON.parse(
      readFileSync(join(root, "scripts/checks/vulnerability-accepted.json"), "utf8"),
    ) as { readonly accepted?: readonly { readonly package?: unknown; readonly title?: unknown }[] };
    expect(accepted.accepted ?? []).toHaveLength(1);
    expect((accepted.accepted ?? [])[0]?.package).toBe("picomatch");
    expect(
      (accepted.accepted ?? []).some(
        (entry) =>
          entry.package === "semver" || String(entry.title).includes("GHSA-rfgr-cjwv-66j6"),
      ),
    ).toBe(false);
    const gateSource = readFileSync(
      join(root, "scripts/checks/vulnerability-gate.ts"),
      "utf8",
    );
    expect(gateSource).not.toContain("semver");
    expect(gateSource).not.toContain("GHSA-rfgr-cjwv-66j6");
  });

  test("write, lint and preflight share impactInputOf, impactPinDetail and one answer type", () => {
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
    const impactSource = readFileSync(join(root, "packages/core/src/domain/impact-scan.ts"), "utf8");
    expect(impactSource).toContain("export type ImpactAnswer = ContractImpactAnswer;");
    expect(impactSource).not.toContain("type ImpactAnswer = {");
    const contractTypes = readFileSync(join(root, "packages/core/src/contracts/contract.ts"), "utf8");
    expect((contractTypes.match(/type ContractImpactAnswer\s*=/gu) ?? []).length).toBe(1);
  });
});
