/**
 * GH-375 TC-MIG-035 — the delivered clean-run parity control and the new
 * per-source goldens.
 *
 * The delivered pair `migrate-proposal.txt` / `migrate-report.txt` is the
 * unmoved control: it is never a regeneration target and its bytes stay as
 * delivered. The new per-source clean, partial and refusal goldens are new
 * files beside it, produced once against the new implementation. Regenerate
 * explicitly and only the new files:
 *   MIGRATE_GOLDEN_UPDATE=1 bun test tests/golden/provider-migrate-golden.test.ts
 */

import { describe, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import type { ProviderComposition } from "@delivery-os/core/contracts";
import { createConfigProgram } from "../../packages/cli/src/edge";
import { type CliDependencies, runCli } from "../../packages/cli/src/index";
import { paddedBytes } from "../fixtures/provider/migrate/bounds";
import { dynamicAt } from "../fixtures/provider/migrate/cases";
import { makeIdentity, makeTempRoot, openStore, removeRoot } from "../fixtures/state/harness";

const ROOT = process.cwd();
const GOLDEN = "tests/fixtures/provider/golden";
const DELIVERED_PROPOSAL = "migrate-proposal.txt";
const DELIVERED_REPORT = "migrate-report.txt";
const CLEAN_PROPOSAL = "migrate-clean-per-source-proposal.txt";
const CLEAN_REPORT = "migrate-clean-per-source-report.txt";
const PARTIAL_PROPOSAL = "migrate-partial-proposal.txt";
const PARTIAL_REPORT = "migrate-partial-report.txt";
const REFUSAL = "migrate-refusal.txt";
const PRIOR_DIR = ".delivery-os";
const TMP_ROOT = join(ROOT, "tmp/tmpdir");

const goldenPath = (name: string): string => join(ROOT, GOLDEN, name);
const readGolden = (name: string): string => readFileSync(goldenPath(name), "utf8");
const updating = (): boolean => process.env.MIGRATE_GOLDEN_UPDATE === "1";

const DELIVERED = new Set([DELIVERED_PROPOSAL, DELIVERED_REPORT]);
const writeGolden = (name: string, text: string): void => {
  if (DELIVERED.has(name)) throw new Error(`refusing to regenerate the delivered control ${name}`);
  mkdirSync(dirname(goldenPath(name)), { recursive: true });
  writeFileSync(goldenPath(name), text);
};

type Scenario = "clean" | "partial" | "refusal";

const migrate = async (
  scenario: Scenario,
): Promise<{
  readonly exitCode: number;
  readonly proposal?: string;
  readonly report?: string;
  readonly summary?: string;
  readonly humanStderr: string;
}> => {
  mkdirSync(TMP_ROOT, { recursive: true });
  const root = mkdtempSync(join(TMP_ROOT, "gh375-migrate-golden-"));
  const repo = join(root, "repo");
  const home = join(root, "home");
  const profiles = join(home, PRIOR_DIR, "config", "profiles");
  mkdirSync(join(repo, ".git"), { recursive: true });
  mkdirSync(profiles, { recursive: true });
  writeFileSync(
    join(profiles, "zai.sh"),
    `${[
      "OC_ADOS_MODEL_PROFILE=balanced",
      "ADOS_ZAI_PEAK_START_UTC=21600",
      "ADOS_ZAI_PEAK_END_UTC=36000",
      "ADOS_HOOK_AGENT=pm",
      "ZAI_API_KEY=sk-live-canary",
    ].join("\n")}\n`,
  );
  if (scenario === "partial" || scenario === "refusal") {
    writeFileSync(join(profiles, "a-dynamic.sh"), dynamicAt(11, "MARKER-GOLDEN"));
  }
  if (scenario === "partial") {
    // A cap skip beside the mapped source: the partial goldens pin the
    // declared-bound `summary` on the skip row and the header.
    writeFileSync(join(profiles, "bytes.sh"), paddedBytes(262145));
  }
  if (scenario === "refusal") rmSync(join(profiles, "zai.sh"));
  const storeRoot = makeTempRoot("gh375-migrate-golden-state");
  try {
    const { store } = openStore(makeIdentity(storeRoot));
    const provider: ProviderComposition = {
      clock: { nowMs: () => 0 },
      credentialPort: { resolve: () => ({ ok: true, material: { value: "" } }) },
      transport: { send: async () => ({ status: 200, bodyText: "{}" }) },
      sleep: { sleep: async () => undefined },
      stateStore: store,
      newFenceToken: () => "fence-migrate-golden",
      migrateFs: {
        exists: (path) => existsSync(path),
        readText: (path) => readFileSync(path, "utf8"),
        readDirectory: (path) => readdirSync(path),
      },
    };
    const program = createConfigProgram({
      workingName: "jaiship",
      environment: { HOME: home },
      cwd: repo,
      homeDirectory: home,
      platform: "linux",
      priorConfigurationDirectoryName: PRIOR_DIR,
      fs: {
        exists: (path) => path === join(repo, ".jaiship", "config.yaml"),
        readText: (path) => readFileSync(path, "utf8"),
      },
      repositoryIo: {
        exists: (path) => path === join(repo, ".git"),
        isFile: () => false,
        readText: () => "",
      },
      provider,
    });
    if (!program.ok) throw new Error("compose");
    const deps: CliDependencies = {
      brand: program.brand,
      clock: { now: () => 0 },
      newRunId: () => "run-gh375-migrate-golden",
      secrets: program.secrets,
      program: program.program,
    };
    const call = async (
      argv: readonly string[],
    ): Promise<{ exitCode: number; stdout: string; stderr: string }> => {
      let stdout = "";
      let stderr = "";
      const exitCode = await runCli(
        ["provider", ...argv],
        {
          stdout: { write: (chunk: string) => (stdout += chunk) },
          stderr: { write: (chunk: string) => (stderr += chunk) },
        },
        deps,
      );
      return { exitCode, stdout, stderr };
    };
    const normalize = (text: string): string =>
      text.replaceAll(home, "<home>").replaceAll(root, "<root>");
    const machine = await call(["migrate", "legacy", "--json"]);
    const human = await call(["migrate", "legacy"]);
    const envelope = JSON.parse(machine.stdout) as {
      data?: { proposal: string; report: unknown };
      error?: { summary: string };
    };
    return {
      exitCode: machine.exitCode,
      ...(envelope.data === undefined
        ? {}
        : {
            proposal: normalize(envelope.data.proposal),
            report: normalize(`${JSON.stringify(envelope.data.report, null, 2)}\n`),
          }),
      ...(envelope.error === undefined ? {} : { summary: normalize(envelope.error.summary) }),
      humanStderr: normalize(human.stderr),
    };
  } finally {
    removeRoot(storeRoot);
    rmSync(root, { recursive: true, force: true });
  }
};

const proposalBody = (text: string): string =>
  text
    .split("\n")
    .filter((line) => !line.startsWith("#"))
    .join("\n");

describe("GH-375 TC-MIG-035 delivered parity and the per-source goldens", () => {
  test("the clean run keeps the delivered provider branch and mapped/unmapped entries", async () => {
    const result = await migrate("clean");
    expect(result.exitCode).toBe(0);
    expect(result.proposal).toBeDefined();
    expect(result.report).toBeDefined();
    const deliveredProposal = readGolden(DELIVERED_PROPOSAL);
    expect(proposalBody(result.proposal as string)).toBe(proposalBody(deliveredProposal));
    const deliveredReport = JSON.parse(readGolden(DELIVERED_REPORT)) as {
      mapped: readonly unknown[];
      unmapped: readonly string[];
    };
    const report = JSON.parse(result.report as string) as {
      mapped: readonly unknown[];
      unmapped: readonly string[];
      sources: readonly { readonly path: string; readonly state: string }[];
    };
    expect(report.mapped).toEqual(deliveredReport.mapped);
    expect(report.unmapped).toEqual(deliveredReport.unmapped);
    expect(report.sources.filter((row) => row.state === "read")).toHaveLength(1);
  });

  test("the new per-source clean goldens match byte for byte", async () => {
    const result = await migrate("clean");
    if (updating()) {
      writeGolden(CLEAN_PROPOSAL, result.proposal as string);
      writeGolden(CLEAN_REPORT, result.report as string);
    }
    expect(result.proposal).toBe(readGolden(CLEAN_PROPOSAL));
    expect(result.report).toBe(readGolden(CLEAN_REPORT));
    expect(result.proposal).toContain("# sources read: <home>/.delivery-os/config/profiles/zai.sh");
    expect(result.proposal).not.toContain("sk-live-canary");
    expect(result.humanStderr).not.toContain("migrate skipped:");
    // The human stream names every mapped entry and the unmapped line (restored).
    const report = JSON.parse(result.report as string) as {
      mapped: readonly { readonly name: string }[];
      unmapped: readonly string[];
    };
    expect(result.humanStderr).toContain("migrate mapped:");
    for (const entry of report.mapped) expect(result.humanStderr).toContain(entry.name);
    expect(result.humanStderr).toContain(`migrate unmapped: ${report.unmapped.join(", ")}`);
  });

  test("the partial goldens carry the skipped header and the partial summary", async () => {
    const result = await migrate("partial");
    expect(result.exitCode).toBe(1);
    if (updating()) {
      writeGolden(PARTIAL_PROPOSAL, result.proposal as string);
      writeGolden(PARTIAL_REPORT, result.report as string);
    }
    expect(result.proposal).toBe(readGolden(PARTIAL_PROPOSAL));
    expect(result.report).toBe(readGolden(PARTIAL_REPORT));
    expect(result.proposal).toContain("# sources skipped:");
    expect(result.proposal).toContain("a-dynamic.sh (dynamic-value at line 11)");
    expect(result.humanStderr).toContain("migrate skipped:");
    expect(result.humanStderr).toContain("migrate legacy partial:");
    const report = JSON.parse(result.report as string) as {
      mapped: readonly { readonly name: string }[];
      unmapped: readonly string[];
    };
    expect(result.humanStderr).toContain("migrate mapped:");
    for (const entry of report.mapped) expect(result.humanStderr).toContain(entry.name);
    expect(result.humanStderr).toContain(`migrate unmapped: ${report.unmapped.join(", ")}`);
  });

  test("the refusal golden is the single content-free summary", async () => {
    const result = await migrate("refusal");
    expect(result.exitCode).toBe(1);
    expect(result.proposal).toBeUndefined();
    expect(result.report).toBeUndefined();
    if (updating()) writeGolden(REFUSAL, `${result.summary ?? ""}\n`);
    expect(`${result.summary ?? ""}\n`).toBe(readGolden(REFUSAL));
    expect(result.summary).toContain("no-mappable-source");
    expect(result.summary).toContain("a-dynamic.sh: dynamic-value at line 11");
    expect(result.summary).not.toContain("MARKER-GOLDEN");
  });

  test("the delivered pair is never a regeneration target", () => {
    expect(() => writeGolden(DELIVERED_PROPOSAL, "mutated")).toThrow("delivered control");
    expect(() => writeGolden(DELIVERED_REPORT, "mutated")).toThrow("delivered control");
  });
});
