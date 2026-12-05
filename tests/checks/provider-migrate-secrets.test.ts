/**
 * GH-350 TC-MIG-005 (checks arm) — the credential firewall across every surface:
 * stdout, stderr, the envelope, `data.proposal`, `data.report`, the diagnostic
 * stream, the verbose stream, the written file, and the serialised parse result.
 *
 * The canary scanner is itself driven over a planted canary, so a scanner that
 * never fires fails rather than passes.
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
import { parseProviderMigrateSource } from "../../packages/core/src/provider/migrate";
import {
  ADMITTED_CANARY,
  admittedCredentialSource,
  admittedUnmappedSource,
  CONSTRUCT_MARKER,
  canaries,
  SKIPPED_CANARY,
  skippedCredentialSource,
} from "../fixtures/provider/migrate/credentials";
import { makeIdentity, makeTempRoot, openStore, removeRoot } from "../fixtures/state/harness";

const TMP_ROOT = join(process.cwd(), "tmp/tmpdir");
const PRIOR_DIR = ".delivery-os";

const CANARIES = [
  "CANARY-API-KEY-0001",
  "CANARY-API-TOKEN-0002",
  "CANARY-ACCESS-TOKEN-0003",
  "CANARY-SECRET-0004",
  "CANARY-PASSWORD-0005",
  "CANARY-PRIVATE-KEY-0006",
  "CANARY-CLIENT-SECRET-0007",
] as const;

const CREDENTIAL_LINES = [
  `OPENAI_API_KEY='${CANARIES[0]}'`,
  `OPENAI_API_TOKEN="${CANARIES[1]}"`,
  `GITHUB_ACCESS_TOKEN=${CANARIES[2]}`,
  `SERVICE_SECRET='${CANARIES[3]}'`,
  `DB_PASSWORD="${CANARIES[4]};with-semicolon"`,
  `DEPLOY_PRIVATE_KEY='${CANARIES[5]}'`,
  `APP_CLIENT_SECRET='${CANARIES[6]}'`,
];

export const canaryHits = (text: string, canaries: readonly string[]): string[] =>
  canaries.filter((canary) => text.includes(canary));

describe("TC-MIG-005 no credential value reaches any surface", () => {
  test("7/7 canaries appear in zero captured bytes across nine surfaces", async () => {
    mkdirSync(TMP_ROOT, { recursive: true });
    const root = mkdtempSync(join(TMP_ROOT, "gh350-migrate-secrets-"));
    const repo = join(root, "repo");
    const home = join(root, "home");
    const profiles = join(home, PRIOR_DIR, "config", "profiles");
    const sourcePath = join(profiles, "creds.sh");
    const sourceText = `${CREDENTIAL_LINES.join("\n")}\n`;
    const target = join(repo, ".jaiship", "config.yaml");
    mkdirSync(join(repo, ".git"), { recursive: true });
    mkdirSync(profiles, { recursive: true });
    writeFileSync(sourcePath, sourceText);
    const storeRoot = makeTempRoot("gh350-migrate-secrets-state");
    try {
      const { store } = openStore(makeIdentity(storeRoot));
      const provider: ProviderComposition = {
        clock: { nowMs: () => 0 },
        credentialPort: { resolve: () => ({ ok: true, material: { value: "" } }) },
        transport: { send: async () => ({ status: 200, bodyText: "{}" }) },
        sleep: { sleep: async () => undefined },
        stateStore: store,
        newFenceToken: () => "fence-migrate-secrets",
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
          exists: (path) => path === target,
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
      let stdout = "";
      let stderr = "";
      const deps: CliDependencies = {
        brand: program.brand,
        clock: { now: () => 0 },
        newRunId: () => "run-gh350-migrate-secrets",
        secrets: program.secrets,
        program: program.program,
      };
      const exitCode = await runCli(
        ["provider", "migrate", "legacy", "--write", "--json", "--verbose"],
        {
          stdout: { write: (chunk: string) => (stdout += chunk) },
          stderr: { write: (chunk: string) => (stderr += chunk) },
        },
        deps,
      );
      expect(exitCode).toBe(0);
      const envelope = JSON.parse(stdout) as {
        data: { proposal: string; report: Record<string, unknown> };
      };
      const written = readFileSync(target, "utf8");
      const parsed = parseProviderMigrateSource({
        kind: "profiles",
        path: sourcePath,
        text: sourceText,
        bytes: Buffer.byteLength(sourceText, "utf8"),
        lines: CREDENTIAL_LINES.length,
      });
      expect(parsed.ok).toBe(true);
      const surfaces: readonly [string, string][] = [
        ["stdout", stdout],
        ["stderr", stderr],
        ["proposal", envelope.data.proposal],
        ["report", JSON.stringify(envelope.data.report)],
        ["written", written],
        ["parse-result", JSON.stringify(parsed)],
      ];
      for (const [label, text] of surfaces) {
        expect(canaryHits(text, CANARIES), label).toEqual([]);
      }
      // The references (names) are disclosed; the values are not.
      expect(envelope.data.proposal).toContain('name: "GITHUB_ACCESS_TOKEN"');
      expect(envelope.data.proposal).toContain('name: "DB_PASSWORD"');
    } finally {
      removeRoot(storeRoot);
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("the skipped-source surface carries only path, reason and line, never a value", () => {
    const skipped = skippedCredentialSource();
    const parsed = parseProviderMigrateSource({
      kind: "profiles",
      path: "/scratch/skipped-creds.sh",
      text: skipped,
      bytes: Buffer.byteLength(skipped, "utf8"),
      lines: skipped.split("\n").length - 1,
    });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.refusal.reason).toBe("shell-construct");
      expect(parsed.refusal.line).toBe(3);
      expect(parsed.refusal.source).toBe("/scratch/skipped-creds.sh");
      expect(JSON.stringify(parsed.refusal)).not.toContain(SKIPPED_CANARY);
      expect(JSON.stringify(parsed.refusal)).not.toContain(CONSTRUCT_MARKER);
    }
    const admitted = admittedCredentialSource();
    const admittedParse = parseProviderMigrateSource({
      kind: "profiles",
      path: "/scratch/admitted-creds.sh",
      text: admitted,
      bytes: Buffer.byteLength(admitted, "utf8"),
      lines: admitted.split("\n").length - 1,
    });
    expect(admittedParse.ok).toBe(true);
    if (admittedParse.ok) {
      expect(JSON.stringify(admittedParse.assignments)).not.toContain(ADMITTED_CANARY);
      expect(admittedParse.assignments.some((entry) => entry.credentialShaped)).toBe(true);
    }
  });

  test("the scanner is non-vacuous: a planted canary fires by name", () => {
    const planted = `proposal: ${CANARIES[0]}`;
    expect(canaryHits(planted, CANARIES)).toEqual([CANARIES[0]]);
    expect(canaryHits("clean", CANARIES)).toEqual([]);
  });
});

/* ------------------------- TC-MIG-030 composed arms ---------------------- */

type SecretsTree = {
  readonly root: string;
  readonly repo: string;
  readonly home: string;
  readonly profilesDir: string;
  readonly hookPath: string;
  readonly target: string;
  write(path: string, text: string): void;
  dispose(): void;
};

const secretsTree = (label: string): SecretsTree => {
  mkdirSync(TMP_ROOT, { recursive: true });
  const root = mkdtempSync(join(TMP_ROOT, `gh375-migrate-composed-${label}-`));
  const repo = join(root, "repo");
  const home = join(root, "home");
  mkdirSync(join(repo, ".git"), { recursive: true });
  const profilesDir = join(home, PRIOR_DIR, "config", "profiles");
  return {
    root,
    repo,
    home,
    profilesDir,
    hookPath: join(home, PRIOR_DIR, "hooks", "pre-opencode-iteration"),
    target: join(repo, ".jaiship", "config.yaml"),
    write: (path, text) => {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text);
    },
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
};

type SecretsRun = {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly envelope?: Record<string, unknown>;
  readonly data?: Record<string, unknown>;
  readonly error?: { readonly code?: string; readonly summary?: string };
  readonly reads: readonly string[];
  readonly lists: readonly string[];
};

const composedMigrate = async (
  scratch: SecretsTree,
  argv: readonly string[],
): Promise<SecretsRun> => {
  const reads: string[] = [];
  const lists: string[] = [];
  const storeRoot = makeTempRoot("gh375-migrate-composed-state");
  try {
    const { store } = openStore(makeIdentity(storeRoot));
    const provider: ProviderComposition = {
      clock: { nowMs: () => 0 },
      credentialPort: { resolve: () => ({ ok: true, material: { value: "" } }) },
      transport: { send: async () => ({ status: 200, bodyText: "{}" }) },
      sleep: { sleep: async () => undefined },
      stateStore: store,
      newFenceToken: () => "fence-gh375-composed",
      migrateFs: {
        exists: (path) => existsSync(path),
        readText: (path) => {
          reads.push(path);
          return readFileSync(path, "utf8");
        },
        readDirectory: (path) => {
          lists.push(path);
          return readdirSync(path);
        },
      },
    };
    const program = createConfigProgram({
      workingName: "jaiship",
      environment: { HOME: scratch.home },
      cwd: scratch.repo,
      homeDirectory: scratch.home,
      platform: "linux",
      priorConfigurationDirectoryName: PRIOR_DIR,
      fs: {
        exists: (path) => path === scratch.target,
        readText: (path) => readFileSync(path, "utf8"),
      },
      repositoryIo: {
        exists: (path) => path === join(scratch.repo, ".git"),
        isFile: () => false,
        readText: () => "",
      },
      provider,
    });
    if (!program.ok) throw new Error("compose");
    let stdout = "";
    let stderr = "";
    const deps: CliDependencies = {
      brand: program.brand,
      clock: { now: () => 0 },
      newRunId: () => "run-gh375-migrate-composed",
      secrets: program.secrets,
      program: program.program,
    };
    const exitCode = await runCli(
      ["provider", ...argv],
      {
        stdout: { write: (chunk: string) => (stdout += chunk) },
        stderr: { write: (chunk: string) => (stderr += chunk) },
      },
      deps,
    );
    const envelope = stdout.trim().startsWith("{")
      ? (JSON.parse(stdout) as Record<string, unknown>)
      : undefined;
    return {
      exitCode,
      stdout,
      stderr,
      ...(envelope === undefined ? {} : { envelope }),
      ...(envelope?.data === undefined ? {} : { data: envelope.data as Record<string, unknown> }),
      ...(envelope?.error === undefined ? {} : { error: envelope.error as SecretsRun["error"] }),
      reads,
      lists,
    };
  } finally {
    removeRoot(storeRoot);
  }
};

const assertNoCanary = (surfaces: readonly (readonly [string, string])[]): void => {
  for (const [label, text] of surfaces) {
    expect(canaryHits(text, canaries), label).toEqual([]);
    expect(text, label).not.toContain(CONSTRUCT_MARKER);
  }
};

describe("TC-MIG-030 credential canaries never reach any verdict surface (composed)", () => {
  test("clean, partial (with --write) and total refusal scan every surface for both canaries", async () => {
    const clean = secretsTree("clean");
    const partial = secretsTree("partial");
    const refusal = secretsTree("refusal");
    try {
      // Clean arm: an admitted source with a credential-shaped name.
      clean.write(join(clean.profilesDir, "admitted-creds.sh"), admittedCredentialSource());
      const cleanMachine = await composedMigrate(clean, ["migrate", "legacy", "--json"]);
      const cleanHuman = await composedMigrate(clean, ["migrate", "legacy"]);
      expect(cleanMachine.exitCode).toBe(0);
      expect(cleanHuman.exitCode).toBe(0);
      const cleanData = cleanMachine.data as {
        proposal: string;
        report: { mapped: { name: string; target: string }[] };
      };
      expect(cleanData.report.mapped).toContainEqual({
        name: "GITHUB_ACCESS_TOKEN",
        target: "provider.credentials.github.sourceKey",
      });
      expect(cleanData.proposal).toContain('name: "GITHUB_ACCESS_TOKEN"');
      assertNoCanary([
        ["clean.stdout", cleanMachine.stdout],
        ["clean.stderr", cleanMachine.stderr],
        ["clean.envelope", JSON.stringify(cleanMachine.envelope)],
        ["clean.report", JSON.stringify(cleanData.report)],
        ["clean.proposal", cleanData.proposal],
        ["clean.human.stdout", cleanHuman.stdout],
        ["clean.human.stderr", cleanHuman.stderr],
      ]);

      // Partial arm: a skipped credential source beside an admitted one, with --write.
      partial.write(join(partial.profilesDir, "skipped-creds.sh"), skippedCredentialSource());
      partial.write(join(partial.profilesDir, "admitted-creds.sh"), admittedCredentialSource());
      const partialMachine = await composedMigrate(partial, ["migrate", "legacy", "--json"]);
      const partialHuman = await composedMigrate(partial, ["migrate", "legacy"]);
      expect(partialMachine.exitCode).toBe(1);
      expect(partialMachine.error).toBeUndefined();
      const partialData = partialMachine.data as {
        proposal: string;
        report: { sources: { path: string; state: string; reason?: string; line?: number }[] };
      };
      const skippedRow = partialData.report.sources.find((row) => row.state === "skipped");
      expect(skippedRow?.path.endsWith("skipped-creds.sh")).toBe(true);
      expect(skippedRow?.reason).toBe("shell-construct");
      expect(skippedRow?.line).toBe(3);
      expect(partialHuman.stderr).toContain("shell-construct at line 3");
      expect(partialData.proposal).toContain("# sources skipped:");
      expect(partialData.proposal).toContain('name: "GITHUB_ACCESS_TOKEN"');
      const partialWrite = await composedMigrate(partial, [
        "migrate",
        "legacy",
        "--write",
        "--json",
      ]);
      expect(partialWrite.exitCode).toBe(1);
      const written = readFileSync(partial.target, "utf8");
      assertNoCanary([
        ["partial.stdout", partialMachine.stdout],
        ["partial.stderr", partialMachine.stderr],
        ["partial.envelope", JSON.stringify(partialMachine.envelope)],
        ["partial.report", JSON.stringify(partialData.report)],
        ["partial.proposal", partialData.proposal],
        ["partial.human.stdout", partialHuman.stdout],
        ["partial.human.stderr", partialHuman.stderr],
        ["partial.write.stdout", partialWrite.stdout],
        ["partial.write.stderr", partialWrite.stderr],
        ["partial.written", written],
      ]);

      // Total-refusal arm: the skipped credential source plus an admitted all-unmapped one.
      refusal.write(join(refusal.profilesDir, "skipped-creds.sh"), skippedCredentialSource());
      refusal.write(join(refusal.profilesDir, "unmapped.sh"), admittedUnmappedSource());
      const absentHook = join(refusal.root, "no-hook");
      const refusalMachine = await composedMigrate(refusal, [
        "migrate",
        "legacy",
        "--hook",
        absentHook,
        "--json",
      ]);
      const refusalHuman = await composedMigrate(refusal, [
        "migrate",
        "legacy",
        "--hook",
        absentHook,
      ]);
      expect(refusalMachine.exitCode).toBe(1);
      expect(refusalMachine.data).toBeUndefined();
      expect(refusalMachine.error?.code).toBe("provider.migrate.refused");
      const refusalSummary = String(refusalMachine.error?.summary);
      expect(refusalSummary).toContain("no-mappable-source");
      expect(refusalSummary).toContain(join(refusal.profilesDir, "skipped-creds.sh"));
      expect(refusalSummary).toContain("shell-construct at line 3");
      expect(refusalSummary).toContain(join(refusal.profilesDir, "unmapped.sh"));
      expect(refusalSummary).toContain("ADOS_HOOK_AGENT");
      expect(existsSync(refusal.target)).toBe(false);
      assertNoCanary([
        ["refusal.stdout", refusalMachine.stdout],
        ["refusal.stderr", refusalMachine.stderr],
        ["refusal.envelope", JSON.stringify(refusalMachine.envelope)],
        ["refusal.human.stdout", refusalHuman.stdout],
        ["refusal.human.stderr", refusalHuman.stderr],
      ]);
    } finally {
      clean.dispose();
      partial.dispose();
      refusal.dispose();
    }
  });
});
