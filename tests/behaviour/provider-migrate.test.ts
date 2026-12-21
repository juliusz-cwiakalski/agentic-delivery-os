/**
 * GH-350 TC-MIG-001..TC-MIG-013, TC-MIG-015 — `provider migrate legacy` reads
 * the legacy profile directory and hook as DATA, maps literals under the closed
 * table, skips the source that carries a construct while the other sources still
 * map, keeps credential values out of every surface, and writes only a new
 * project-committed document.
 *
 * Every case materialises a scratch home, checkout, and legacy tree under
 * `tmp/tmpdir`; the migration's file facts are injected over the real node facts
 * with per-path read counters, so "read once" and "never opened" are positive
 * observations. The one shell execution in this file is the TC-MIG-004 positive
 * control, run through `Bun.spawnSync`.
 */

import { describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import type { ProviderComposition } from "@delivery-os/core/contracts";
import { createConfigProgram } from "../../packages/cli/src/edge";
import { type CliDependencies, runCli } from "../../packages/cli/src/index";
import {
  buildProviderMigrationProposal,
  type ProviderMigrateAssignment,
  type ProviderMigrateTable,
} from "../../packages/core/src/provider/migrate";
import {
  BOUND_MARKER,
  countFixtureA,
  countFixtureB,
  paddedBytes,
  paddedLines,
  staticHook,
} from "../fixtures/provider/migrate/bounds";
import {
  canarySuffixes,
  hostileSource,
  recordingSource,
} from "../fixtures/provider/migrate/canary-execution";
import {
  DUPLICATE_NAME,
  duplicateFiles,
  duplicateHook,
  FIRST_LITERAL,
  LATER_LITERAL,
} from "../fixtures/provider/migrate/duplicate-name";
import {
  HOOK_BYTES,
  HOOK_FIRST_OFFENDING_LINE,
  HOOK_LINES,
  HOOK_MARKER,
  hookDeclarativeTwin,
  hookShape,
  largeStaticFixture,
} from "../fixtures/provider/migrate/hook-shape";
import {
  acceptedOne,
  acceptedZero,
  DISCLOSURE_MARKER,
  derivedAgentConstructor,
  derivedAgentPrototype,
  derivedAgentPrototypeName,
  derivedAgentPrototypeOnly,
  derivedProfileConstructor,
  derivedProfilePrototype,
  derivedProfilePrototypeName,
  derivedProfilePrototypeOnly,
  flagAbsent,
  flagBesideMapping,
  flagOnly,
} from "../fixtures/provider/migrate/mapping-disclosure";
import {
  MIXED_MARKER,
  mixedControl,
  mixedDirectory,
  mixedVariants,
  reasonVariant,
} from "../fixtures/provider/migrate/mixed-directory";
import {
  REFERENCE_HOST_LINES,
  referenceHook,
  referenceProfiles,
} from "../fixtures/provider/migrate/reference-host";
import { SELECTION_CONTROL, SELECTION_FILES } from "../fixtures/provider/migrate/selection";
import { makeIdentity, makeTempRoot, openStore, removeRoot } from "../fixtures/state/harness";

const TMP_ROOT = join(process.cwd(), "tmp/tmpdir");
const PRIOR_DIR = ".delivery-os";
const CONFIG_DIR = ".jaiship";
const SHIPPED_HOOK = join(process.cwd(), "scripts/hooks/pre-opencode-iteration-zai.sh");

type Tree = {
  readonly root: string;
  readonly repo: string;
  readonly home: string;
  readonly profilesDir: string;
  readonly hookPath: string;
  readonly target: string;
  write(path: string, text: string): void;
  dispose(): void;
};

const tree = (label: string): Tree => {
  mkdirSync(TMP_ROOT, { recursive: true });
  const root = mkdtempSync(join(TMP_ROOT, `gh350-migrate-${label}-`));
  const repo = join(root, "repo");
  const home = join(root, "home");
  mkdirSync(join(repo, ".git"), { recursive: true });
  const profilesDir = join(home, PRIOR_DIR, "config", "profiles");
  const hookPath = join(home, PRIOR_DIR, "hooks", "pre-opencode-iteration");
  const write = (path: string, text: string): void => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  };
  return {
    root,
    repo,
    home,
    profilesDir,
    hookPath,
    target: join(repo, CONFIG_DIR, "config.yaml"),
    write,
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
};

type Counts = {
  readonly reads: readonly string[];
  readonly exists: readonly string[];
  readonly lists: readonly string[];
};

const nodeFacts = () => {
  const reads: string[] = [];
  const exists: string[] = [];
  const lists: string[] = [];
  return {
    facts: {
      exists: (path: string) => {
        exists.push(path);
        return existsSync(path);
      },
      readText: (path: string) => {
        reads.push(path);
        return readFileSync(path, "utf8");
      },
      readDirectory: (path: string) => {
        lists.push(path);
        return readdirSync(path);
      },
    },
    counts: (): Counts => ({ reads: [...reads], exists: [...exists], lists: [...lists] }),
  };
};

type Run = {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly data?: Record<string, unknown>;
  readonly error?: { readonly code?: string; readonly summary?: string };
  readonly counts: Counts;
};

const run = async (
  scratch: Tree,
  argv: readonly string[],
  options: {
    readonly cwd?: string;
    readonly failRead?: string;
    readonly failList?: string;
    readonly sizes?: Readonly<Record<string, number>>;
    readonly withoutPrior?: boolean;
    readonly environment?: Readonly<Record<string, string | undefined>>;
  } = {},
): Promise<Run> => {
  const recorder = nodeFacts();
  const storeRoot = makeTempRoot("gh350-migrate-state");
  try {
    const { store } = openStore(makeIdentity(storeRoot));
    const cwd = options.cwd ?? scratch.repo;
    const provider: ProviderComposition = {
      clock: { nowMs: () => 0 },
      credentialPort: { resolve: () => ({ ok: true, material: { value: "" } }) },
      transport: { send: async () => ({ status: 200, bodyText: "{}" }) },
      sleep: { sleep: async () => undefined },
      stateStore: store,
      newFenceToken: () => "fence-migrate",
      migrateFs: {
        exists: recorder.facts.exists,
        readText: (path) => {
          if (options.failRead !== undefined && path === options.failRead) {
            throw new Error("unreadable");
          }
          return recorder.facts.readText(path);
        },
        readDirectory: (path) => {
          if (options.failList !== undefined && path === options.failList) {
            throw new Error("unlistable");
          }
          return recorder.facts.readDirectory(path);
        },
        ...(options.sizes === undefined ? {} : { size: (path: string) => options.sizes?.[path] }),
      },
    };
    const program = createConfigProgram({
      workingName: "jaiship",
      environment: { HOME: scratch.home, ...options.environment },
      cwd,
      homeDirectory: scratch.home,
      platform: "linux",
      ...(options.withoutPrior === true ? {} : { priorConfigurationDirectoryName: PRIOR_DIR }),
      fs: {
        exists: (path) => path === join(cwd, CONFIG_DIR, "config.yaml"),
        readText: (path) => readFileSync(path, "utf8"),
      },
      repositoryIo: {
        exists: (path) => path === join(cwd, ".git"),
        isFile: () => false,
        readText: () => "",
      },
      provider,
    });
    if (!program.ok) throw new Error("the provider program did not compose");
    let stdout = "";
    let stderr = "";
    const deps: CliDependencies = {
      brand: program.brand,
      clock: { now: () => 0 },
      newRunId: () => "run-gh350-migrate",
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
    const parsed = stdout.trim().startsWith("{")
      ? (JSON.parse(stdout) as Record<string, unknown>)
      : undefined;
    return {
      exitCode,
      stdout,
      stderr,
      ...(parsed === undefined
        ? {}
        : {
            ...(parsed.data === undefined ? {} : { data: parsed.data as Record<string, unknown> }),
            ...(parsed.error === undefined ? {} : { error: parsed.error as Run["error"] }),
          }),
      counts: recorder.counts(),
    };
  } finally {
    removeRoot(storeRoot);
  }
};

const proposalOf = (result: Run): string => {
  const data = result.data;
  if (data === undefined) throw new Error(`no data: ${result.stdout}${result.stderr}`);
  return data.proposal as string;
};

const reportOf = (result: Run): Record<string, unknown> => {
  const data = result.data;
  if (data === undefined) throw new Error(`no report: ${result.stdout}${result.stderr}`);
  return data.report as Record<string, unknown>;
};

type SourceRow = {
  readonly kind: string;
  readonly path: string;
  readonly state: string;
  readonly bytes?: number;
  readonly reason?: string;
  readonly line?: number;
  readonly summary?: string;
};

const sourcesOf = (result: Run): readonly SourceRow[] =>
  (reportOf(result).sources as readonly SourceRow[]) ?? [];

const mappedOf = (result: Run): readonly { readonly name: string; readonly target: string }[] =>
  (reportOf(result).mapped as readonly { readonly name: string; readonly target: string }[]) ?? [];

const unmappedOf = (result: Run): readonly string[] =>
  (reportOf(result).unmapped as readonly string[]) ?? [];

/** Snapshot the prototype's own-property names so a polluted run is observable (AC-F5-1). */
const prototypeOwnNames = (): readonly string[] =>
  Object.getOwnPropertyNames(Object.prototype).sort();

/** Read a node's own data value, never an inherited member (F-33). */
const ownValue = (node: Record<string, unknown>, key: string): unknown =>
  Object.getOwnPropertyDescriptor(node, key)?.value;

const materialize = (
  scratch: Tree,
  files: Readonly<Record<string, string>>,
  directory = scratch.profilesDir,
): void => {
  for (const [name, text] of Object.entries(files)) scratch.write(join(directory, name), text);
};

const normalized = (result: Run, scratch: Tree, dynamic?: string): string => {
  let text = result.stdout.replaceAll(scratch.root, "<root>");
  if (dynamic !== undefined) text = text.replaceAll(dynamic, "<dynamic>");
  return text;
};

const VALID = "ADOS_ZAI_PEAK_START_UTC=21600\nADOS_ZAI_PEAK_END_UTC=36000\n";

const treeSnapshot = (root: string): readonly string[] => {
  const entries: string[] = [];
  const walk = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) {
        walk(path);
        continue;
      }
      const stat = statSync(path, { bigint: true });
      entries.push(
        `${relative(root, path)}|${stat.mode}|${stat.mtimeNs}|${createHash("sha256")
          .update(readFileSync(path))
          .digest("hex")}`,
      );
    }
  };
  if (existsSync(root)) walk(root);
  return entries.sort();
};

/* -------------------------------- TC-MIG-001 ----------------------------- */

describe("TC-MIG-001 source discovery, overrides, and the absent/no-source split", () => {
  test("both present: both sources read once and one proposal is emitted", async () => {
    const scratch = tree("both");
    try {
      scratch.write(join(scratch.profilesDir, "zai.sh"), VALID);
      scratch.write(scratch.hookPath, "ADOS_ZAI_BUFFER_SECONDS=1800\n");
      const result = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(result.exitCode).toBe(0);
      expect(result.counts.reads.filter((path) => path.endsWith("zai.sh"))).toHaveLength(1);
      expect(result.counts.reads.filter((path) => path === scratch.hookPath)).toHaveLength(1);
      expect(proposalOf(result)).toContain("bufferSeconds: 1800");
    } finally {
      scratch.dispose();
    }
  }, 30_000);

  test("profiles-only reports the hook absent and still migrates", async () => {
    const scratch = tree("profiles-only");
    try {
      scratch.write(join(scratch.profilesDir, "zai.sh"), VALID);
      const result = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(result.exitCode).toBe(0);
      const report = reportOf(result) as { sources: Array<{ kind: string; state: string }> };
      expect(report.sources.find((source) => source.kind === "hook")?.state).toBe("absent");
      expect(proposalOf(result)).toContain("startSecondsOfDay: 21600");
    } finally {
      scratch.dispose();
    }
  }, 30_000);

  test("hook-only reports the profiles absent and still migrates", async () => {
    const scratch = tree("hook-only");
    try {
      scratch.write(scratch.hookPath, "ADOS_ZAI_MAX_SLEEP_LOOPS=12\n");
      const result = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(result.exitCode).toBe(0);
      const report = reportOf(result) as { sources: Array<{ kind: string; state: string }> };
      expect(report.sources.find((source) => source.kind === "profiles")?.state).toBe("absent");
      expect(proposalOf(result)).toContain("maxSleepLoops: 12");
    } finally {
      scratch.dispose();
    }
  }, 30_000);

  test("both absent refuses no-source at exit 1", async () => {
    const scratch = tree("absent");
    try {
      const result = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(result.exitCode).toBe(1);
      expect(result.error?.code).toBe("provider.migrate.refused");
      expect(result.error?.summary).toContain("no-source");
      expect(result.stdout).not.toContain("provider:");
    } finally {
      scratch.dispose();
    }
  }, 30_000);

  test("the overrides win and the default paths are never opened", async () => {
    const scratch = tree("override");
    try {
      const alt = join(scratch.root, "alt");
      scratch.write(join(scratch.profilesDir, "default.sh"), "ADOS_ZAI_PEAK_START_UTC=1\n");
      scratch.write(scratch.hookPath, "ADOS_ZAI_PEAK_END_UTC=2\n");
      scratch.write(join(alt, "profiles", "chosen.sh"), "ADOS_ZAI_PEAK_START_UTC=32400\n");
      scratch.write(join(alt, "hook"), "ADOS_ZAI_PEAK_END_UTC=46800\n");
      const result = await run(scratch, [
        "migrate",
        "legacy",
        "--profiles-dir",
        join(alt, "profiles"),
        "--hook",
        join(alt, "hook"),
        "--json",
      ]);
      expect(result.exitCode).toBe(0);
      expect(result.counts.reads).not.toContain(join(scratch.profilesDir, "default.sh"));
      expect(result.counts.reads).not.toContain(scratch.hookPath);
      expect(result.counts.lists).not.toContain(scratch.profilesDir);
      const proposal = proposalOf(result);
      expect(proposal).toContain("startSecondsOfDay: 32400");
      expect(proposal).toContain("endSecondsOfDay: 46800");
    } finally {
      scratch.dispose();
    }
  }, 30_000);
});

/* -------------------------------- TC-MIG-002 ----------------------------- */

describe("TC-MIG-002 the accepted subset is exactly the declared grammar", () => {
  test("comments are ignored entirely and quoted and bare tokens copy verbatim", async () => {
    const scratch = tree("subset");
    try {
      const canary = join(scratch.root, "comment-canary");
      scratch.write(
        join(scratch.profilesDir, "zai.sh"),
        [
          "# a comment with $(touch /tmp/does-not-matter)",
          `# another with ; rm -rf / ${canary}`,
          "",
          "OC_ADOS_MODEL_PROFILE=balanced",
          "OC_ADOS_AGENT_RAVEN_MODEL='anthropic/claude'",
          'ADOS_ZAI_PEAK_START_UTC="21600"',
          "ADOS_ZAI_PEAK_END_UTC=36000",
          "export ADOS_ZAI_BUFFER_SECONDS=7200",
          "ZAI_API_KEY=sk-live-canary",
        ].join("\n"),
      );
      const result = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(result.exitCode).toBe(0);
      const proposal = proposalOf(result);
      expect(proposal).toContain('base: "balanced"');
      expect(proposal).toContain('model: "anthropic/claude"');
      expect(proposal).toContain("startSecondsOfDay: 21600");
      expect(proposal).toContain("bufferSeconds: 7200");
      expect(proposal).not.toContain("does-not-matter");
      expect(result.stdout).not.toContain("rm -rf");
      expect(existsSync(canary)).toBe(false);
      const report = reportOf(result) as { mapped: Array<{ name: string }> };
      expect(report.mapped.map((entry) => entry.name)).toEqual([
        "OC_ADOS_MODEL_PROFILE",
        "OC_ADOS_AGENT_RAVEN_MODEL",
        "ADOS_ZAI_PEAK_START_UTC",
        "ADOS_ZAI_PEAK_END_UTC",
        "ADOS_ZAI_BUFFER_SECONDS",
        "ZAI_API_KEY",
      ]);
    } finally {
      scratch.dispose();
    }
  }, 30_000);
});

/* -------------------------------- TC-MIG-003 ----------------------------- */

const CONSTRUCTS: readonly {
  readonly label: string;
  readonly construct: string;
  readonly reason: "shell-construct" | "dynamic-value";
  readonly line?: number;
}[] = [
  { label: "function definition", construct: "foo() {\n  echo hi\n}", reason: "shell-construct" },
  { label: "compound command", construct: "a=1; b=2", reason: "shell-construct" },
  { label: "source", construct: "source /tmp/policy", reason: "shell-construct" },
  { label: "dot-source", construct: ". /tmp/policy", reason: "shell-construct" },
  { label: "eval", construct: 'eval "echo hi"', reason: "shell-construct" },
  { label: "set", construct: "set -e", reason: "shell-construct" },
  { label: "unset", construct: "unset X", reason: "shell-construct" },
  { label: "readonly", construct: "readonly X=1", reason: "shell-construct" },
  { label: "heredoc", construct: "cat <<EOF", reason: "shell-construct" },
  {
    label: "redirection",
    construct: "ADOS_ZAI_BUFFER_SECONDS=1 > /tmp/out",
    reason: "shell-construct",
  },
  { label: "pipeline", construct: "ADOS_ZAI_BUFFER_SECONDS=1 | cat", reason: "shell-construct" },
  {
    label: "command substitution",
    construct: "ADOS_ZAI_BUFFER_SECONDS=$(touch /tmp/x)",
    reason: "dynamic-value",
  },
  {
    label: "arithmetic expansion",
    construct: "ADOS_ZAI_BUFFER_SECONDS=$((1+1))",
    reason: "dynamic-value",
  },
  { label: "array", construct: "arr=(a b)", reason: "shell-construct" },
  { label: "multi-command line", construct: "true; false", reason: "shell-construct" },
  {
    label: "expansion-bearing value",
    construct: `ADOS_ZAI_BUFFER_SECONDS=\${HOME}`,
    reason: "dynamic-value",
  },
];

describe("TC-MIG-003 anything outside the subset skips its source; a lone source is no-mappable-source", () => {
  test("16/16 constructs skip with the declared reason, path and line, and no proposal", async () => {
    for (const entry of CONSTRUCTS) {
      const scratch = tree(`construct-${entry.label.replaceAll(" ", "-")}`);
      try {
        const file = join(scratch.profilesDir, "bad.sh");
        scratch.write(file, `${VALID}${entry.construct}\n`);
        const before = treeSnapshot(scratch.root);
        const result = await run(scratch, ["migrate", "legacy", "--json"]);
        expect(result.exitCode, entry.label).toBe(1);
        expect(result.error?.code, entry.label).toBe("provider.migrate.refused");
        expect(result.error?.summary, entry.label).toContain("no-mappable-source");
        expect(result.error?.summary, entry.label).toContain(entry.reason);
        expect(result.error?.summary, entry.label).toContain(file);
        const line = entry.line ?? 3;
        expect(result.error?.summary, entry.label).toContain(`at line ${line}`);
        expect(result.stdout, entry.label).not.toContain("provider:");
        expect(treeSnapshot(scratch.root), entry.label).toEqual(before);
      } finally {
        scratch.dispose();
      }
    }
  }, 30_000);
});

/* -------------------------------- TC-MIG-004 ----------------------------- */

describe("TC-MIG-004 nothing is executed, sourced, word-split, or shelled out", () => {
  test("hostile sources create no canary, and the control arm's shell does", async () => {
    const scratch = tree("noexec");
    try {
      const canary = join(scratch.root, "executed-canary");
      scratch.write(
        join(scratch.profilesDir, "hostile.sh"),
        [
          `ADOS_ZAI_BUFFER_SECONDS=$(touch ${canary}-substitution)`,
          `ADOS_ZAI_BUFFER_SECONDS=\`touch ${canary}-backtick\``,
          `eval "touch ${canary}-eval"`,
          `source ${canary}-source`,
          `exec 3>${canary}-redirect`,
        ].join("\n"),
      );
      const result = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(result.exitCode).toBe(1);
      expect(existsSync(canary)).toBe(false);
      for (const suffix of ["-substitution", "-backtick", "-eval", "-source", "-redirect"]) {
        expect(existsSync(`${canary}${suffix}`), suffix).toBe(false);
      }
      // Positive control: the same text executed by a real shell does create it,
      // so the absence above is "not executed", not "not looked for".
      const control = `${canary}-control`;
      Bun.spawnSync(["bash", "-c", `touch ${control}`]);
      expect(existsSync(control)).toBe(true);
    } finally {
      scratch.dispose();
    }
  }, 30_000);
});

/* -------------------------------- TC-MIG-005 ----------------------------- */

describe("TC-MIG-005 the credential firewall classifies the name first", () => {
  const CREDENTIALS: readonly [string, string][] = [
    ["OPENAI_API_KEY", "CANARY-API-KEY-1"],
    ["OPENAI_API_TOKEN", "CANARY-API-TOKEN-2"],
    ["GITHUB_ACCESS_TOKEN", "CANARY-ACCESS-TOKEN-3"],
    ["SERVICE_SECRET", "CANARY-SECRET-4"],
    ["DB_PASSWORD", "CANARY-PASSWORD-5"],
    ["DEPLOY_PRIVATE_KEY", "CANARY-PRIVATE-KEY-6"],
    ["APP_CLIENT_SECRET", "CANARY-CLIENT-SECRET-7"],
  ];

  test("7/7 produce only a reference and no canary reaches any output", async () => {
    const scratch = tree("firewall");
    try {
      const lines = CREDENTIALS.map(([name, value]) => `${name}='${value}'`);
      scratch.write(join(scratch.profilesDir, "creds.sh"), `${lines.join("\n")}\n`);
      const result = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(result.exitCode).toBe(0);
      const proposal = proposalOf(result);
      for (const [, value] of CREDENTIALS) {
        expect(result.stdout).not.toContain(value);
        expect(result.stderr).not.toContain(value);
      }
      expect(proposal).not.toContain("CANARY-");
      const report = reportOf(result) as { mapped: Array<{ name: string; target: string }> };
      expect(report.mapped.map((entry) => entry.name)).toEqual(CREDENTIALS.map(([name]) => name));
      expect(report.mapped.map((entry) => entry.target)).toEqual([
        "provider.credentials.openai.sourceKey",
        "provider.credentials.openai.sourceKey",
        "provider.credentials.github.sourceKey",
        "provider.credentials.service.sourceKey",
        "provider.credentials.db.sourceKey",
        "provider.credentials.deploy.sourceKey",
        "provider.credentials.app-client.sourceKey",
      ]);
    } finally {
      scratch.dispose();
    }
  }, 30_000);

  test("a non-credential value is not blanket-redacted", async () => {
    const scratch = tree("firewall-control");
    try {
      scratch.write(
        join(scratch.profilesDir, "zai.sh"),
        "OC_ADOS_MODEL_PROFILE=visible-value\nZAI_API_KEY=CANARY-HIDDEN\n",
      );
      const result = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(result.exitCode).toBe(0);
      expect(proposalOf(result)).toContain("visible-value");
      expect(result.stdout).not.toContain("CANARY-HIDDEN");
    } finally {
      scratch.dispose();
    }
  }, 30_000);
});

/* -------------------------------- TC-MIG-006 ----------------------------- */

describe("TC-MIG-006 the mapping table is literal-to-literal and closed", () => {
  test("every recognised name maps to its declared target with the literal copied", async () => {
    const scratch = tree("mapping");
    try {
      scratch.write(
        join(scratch.profilesDir, "all.sh"),
        `${[
          "OC_ADOS_MODEL_PROFILE=balanced",
          "OC_ADOS_AGENT_RAVEN_MODEL=anthropic/claude",
          "ADOS_ZAI_PEAK_START_UTC=21600",
          "ADOS_ZAI_PEAK_END_UTC=36000",
          "ADOS_ZAI_BUFFER_SECONDS=7200",
          "ADOS_ZAI_MAX_SLEEP_LOOPS=24",
          "ADOS_ZAI_QUOTA_DISABLED=1",
          "ZAI_API_KEY=sk-live-canary",
        ].join("\n")}\n`,
      );
      const result = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(result.exitCode).toBe(0);
      const proposal = proposalOf(result);
      expect(proposal).toContain('base: "balanced"');
      expect(proposal).toContain("startSecondsOfDay: 21600");
      expect(proposal).toContain("endSecondsOfDay: 36000");
      expect(proposal).toContain("bufferSeconds: 7200");
      expect(proposal).toContain("maxSleepLoops: 24");
      expect(proposal).toContain("enabled: false");
      expect(proposal).toContain('name: "ZAI_API_KEY"');
      const report = reportOf(result) as { mapped: Array<{ name: string; target: string }> };
      expect(report.mapped).toHaveLength(8);
      expect(report.mapped.map((entry) => entry.target)).toContain(
        "provider.profiles.profiles.balanced.seats.raven.model",
      );
    } finally {
      scratch.dispose();
    }
  }, 30_000);

  test("ADOS_ZAI_QUOTA_DISABLED translates only 1 and 0; absent is no mapping; another literal is a disclosure", async () => {
    const translate = async (line: string) => {
      const scratch = tree("quota-disabled");
      try {
        scratch.write(
          join(scratch.profilesDir, "zai.sh"),
          `ADOS_ZAI_PEAK_START_UTC=21600\n${line}`,
        );
        return { result: await run(scratch, ["migrate", "legacy", "--json"]), scratch };
      } finally {
        scratch.dispose();
      }
    };
    const one = await translate("ADOS_ZAI_QUOTA_DISABLED=1");
    expect(proposalOf(one.result)).toContain("enabled: false");
    const zero = await translate("ADOS_ZAI_QUOTA_DISABLED=0");
    expect(proposalOf(zero.result)).toContain("enabled: true");
    const absent = await translate("");
    expect(proposalOf(absent.result)).not.toContain("enabled:");
    const yes = await translate("ADOS_ZAI_QUOTA_DISABLED=yes");
    expect(yes.result.exitCode).toBe(0);
    expect((reportOf(yes.result) as { unmapped: string[] }).unmapped).toContain(
      "ADOS_ZAI_QUOTA_DISABLED",
    );
    expect(proposalOf(yes.result)).not.toContain("enabled:");
  }, 30_000);
});

/* -------------------------------- TC-MIG-007 ----------------------------- */

describe("TC-MIG-007 unaddressable and unrecognised names are disclosed and omitted", () => {
  test("an all-unmapped run refuses by name; beside a mapped name the list is disclosed", async () => {
    const names = [
      "SOMETHING_UNKNOWN",
      "ADOS_ZAI_CONDITIONS",
      "ADOS_HOOK_AGENT",
      "ADOS_HOOK_ENV_V1",
      "OC_ADOS_AGENT_X_MODEL",
    ];
    const scratch = tree("unmapped");
    try {
      scratch.write(
        join(scratch.profilesDir, "zai.sh"),
        `${names.map((name) => `${name}=1`).join("\n")}\n`,
      );
      const refused = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(refused.exitCode).toBe(1);
      const summary = String(refused.error?.summary);
      expect(summary).toContain("no-mappable-source");
      for (const name of names) expect(summary).toContain(name);
      expect(refused.stdout).not.toContain("provider:");

      scratch.write(join(scratch.profilesDir, "peak.sh"), "ADOS_ZAI_PEAK_START_UTC=21600\n");
      const disclosed = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(disclosed.exitCode).toBe(0);
      const report = reportOf(disclosed) as { unmapped: string[]; mapped: unknown[] };
      expect(report.unmapped).toEqual(names);
      expect(report.mapped).toHaveLength(1);
      const proposal = proposalOf(disclosed);
      expect(proposal).not.toContain("some/model");
      expect(proposal).not.toContain("busy");
    } finally {
      scratch.dispose();
    }
  }, 30_000);
});

/* -------------------------------- TC-MIG-008 ----------------------------- */

describe("TC-MIG-008 the proposal is deterministic and validated before output", () => {
  test("two builds are byte-identical, carry only the provider branch, and pass the delivered schema", async () => {
    const scratch = tree("deterministic");
    try {
      scratch.write(join(scratch.profilesDir, "zai.sh"), `${VALID}ADOS_HOOK_AGENT=pm\n`);
      const first = await run(scratch, ["migrate", "legacy", "--json"]);
      const second = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(first.exitCode).toBe(0);
      expect(proposalOf(second)).toBe(proposalOf(first));
      const proposal = proposalOf(first);
      const keys = proposal
        .split("\n")
        .filter((line) => line.length > 0 && !line.startsWith("#") && !line.startsWith(" "))
        .map((line) => line.split(":")[0]);
      expect(keys).toEqual(["$schema", "provider"]);
      expect(proposal).not.toContain("generator");
      expect(proposal).toContain("# unmapped names: ADOS_HOOK_AGENT");
      expect(proposal).toContain("startSecondsOfDay: 21600");
    } finally {
      scratch.dispose();
    }
  }, 30_000);
});

/* -------------------------------- TC-MIG-009 ----------------------------- */

describe("TC-MIG-009 every emitted proposal is accepted by the configuration path", () => {
  test("10/10 proposals resolve through a composed config read", async () => {
    const variants = [
      "ADOS_ZAI_PEAK_START_UTC=21600",
      "ADOS_ZAI_PEAK_START_UTC=21601",
      "ADOS_ZAI_PEAK_END_UTC=36000",
      "ADOS_ZAI_PEAK_END_UTC=36001",
      "ADOS_ZAI_BUFFER_SECONDS=7200",
      "ADOS_ZAI_BUFFER_SECONDS=1800",
      "ADOS_ZAI_MAX_SLEEP_LOOPS=24",
      "ADOS_ZAI_MAX_SLEEP_LOOPS=12",
      "ADOS_ZAI_QUOTA_DISABLED=1",
      "ADOS_ZAI_QUOTA_DISABLED=0",
    ];
    for (const [index, line] of variants.entries()) {
      const scratch = tree(`config-read-${index}`);
      try {
        scratch.write(join(scratch.profilesDir, "zai.sh"), `${line}\nZAI_API_KEY=sk-live-canary\n`);
        const migrated = await run(scratch, ["migrate", "legacy", "--json"]);
        expect(migrated.exitCode, line).toBe(0);
        scratch.write(scratch.target, proposalOf(migrated));
        const program = createConfigProgram({
          workingName: "jaiship",
          environment: { HOME: scratch.home },
          cwd: scratch.repo,
          homeDirectory: scratch.home,
          platform: "linux",
          fs: {
            exists: (path) => path === scratch.target,
            readText: (path) => readFileSync(path, "utf8"),
          },
          repositoryIo: {
            exists: (path) => path === join(scratch.repo, ".git"),
            isFile: () => false,
            readText: () => "",
          },
        });
        if (!program.ok) throw new Error("compose");
        const definition = program.program.commands.config;
        if (definition === undefined) throw new Error("config command absent");
        const config = (await definition.handler({
          command: "config",
          flags: {},
          argv: [],
          positionals: ["debug"],
          brand: program.brand,
        } as never)) as { data?: { config?: Record<string, unknown> }; error?: unknown };
        expect(config.error, line).toBeUndefined();
        expect(config.data?.config?.provider, line).toBeDefined();
      } finally {
        scratch.dispose();
      }
    }
  }, 30_000);

  test("a mapped value that cannot satisfy the schema refuses proposal-invalid with empty stdout", async () => {
    const scratch = tree("proposal-invalid");
    try {
      scratch.write(join(scratch.profilesDir, "zai.sh"), "ADOS_ZAI_PEAK_START_UTC=not-a-number\n");
      const result = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(result.exitCode).toBe(1);
      expect(result.error?.code).toBe("provider.migrate.refused");
      expect(result.error?.summary).toContain("proposal-invalid");
      expect(result.stdout).not.toContain("provider:");
    } finally {
      scratch.dispose();
    }
  }, 30_000);
});

/* -------------------------------- TC-MIG-010 ----------------------------- */

describe("TC-MIG-010 --write creates at most one document and never merges", () => {
  test("absent: exactly one new file whose bytes equal the proposal; nothing else changes", async () => {
    const scratch = tree("write-absent");
    try {
      scratch.write(join(scratch.profilesDir, "zai.sh"), VALID);
      const legacyBefore = treeSnapshot(join(scratch.home, PRIOR_DIR));
      const result = await run(scratch, ["migrate", "legacy", "--write", "--json"]);
      expect(result.exitCode).toBe(0);
      expect(readFileSync(scratch.target, "utf8")).toBe(proposalOf(result));
      const report = reportOf(result) as { writtenPath: string };
      expect(report.writtenPath).toBe(scratch.target);
      expect(treeSnapshot(join(scratch.home, PRIOR_DIR))).toEqual(legacyBefore);
      expect(readdirSync(join(scratch.repo, CONFIG_DIR))).toEqual(["config.yaml"]);
    } finally {
      scratch.dispose();
    }
  }, 30_000);

  test("present: target-exists, the document is never read or modified, legacy unchanged", async () => {
    const scratch = tree("write-present");
    try {
      scratch.write(join(scratch.profilesDir, "zai.sh"), VALID);
      scratch.write(scratch.target, "provider:\n  defaultChain: keep-me\n");
      const before = treeSnapshot(scratch.root);
      const result = await run(scratch, ["migrate", "legacy", "--write", "--json"]);
      expect(result.exitCode).toBe(1);
      expect(result.error?.summary).toContain("target-exists");
      expect(result.counts.reads).not.toContain(scratch.target);
      expect(treeSnapshot(scratch.root)).toEqual(before);
    } finally {
      scratch.dispose();
    }
  }, 30_000);
});

/* -------------------------------- TC-MIG-011 ----------------------------- */

describe("TC-MIG-011 every read is bounded, read once, and refuses rather than degrades", () => {
  const padded = (bytes: number): string => paddedBytes(bytes);

  test("bytes: cap-1 and cap are accepted, cap+1 refuses naming the constant", async () => {
    for (const bytes of [262143, 262144, 262145]) {
      const scratch = tree(`bytes-${bytes}`);
      try {
        const text = padded(bytes);
        expect(Buffer.byteLength(text, "utf8")).toBe(bytes);
        scratch.write(join(scratch.profilesDir, "zai.sh"), text);
        const result = await run(scratch, ["migrate", "legacy", "--json"]);
        if (bytes <= 262144) {
          expect(result.exitCode, String(bytes)).toBe(0);
          expect(
            mappedOf(result).some((entry) => entry.name === "ADOS_ZAI_MAX_SLEEP_LOOPS"),
            String(bytes),
          ).toBe(true);
        } else {
          expect(result.exitCode).toBe(1);
          expect(result.error?.summary).toContain("oversized-source");
          expect(result.error?.summary).toContain("PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 262144");
          expect(result.counts.reads.filter((path) => path.endsWith("zai.sh"))).toHaveLength(1);
        }
      } finally {
        scratch.dispose();
      }
    }
  }, 30_000);

  test("lines: 1999 and 2000 are accepted, 2001 refuses naming the constant", async () => {
    for (const lines of [1999, 2000, 2001]) {
      const scratch = tree(`lines-${lines}`);
      try {
        scratch.write(join(scratch.profilesDir, "zai.sh"), paddedLines(lines));
        const result = await run(scratch, ["migrate", "legacy", "--json"]);
        if (lines <= 2000) {
          expect(result.exitCode, String(lines)).toBe(0);
        } else {
          expect(result.exitCode).toBe(1);
          expect(result.error?.summary).toContain("PROVIDER_MIGRATE_SOURCE_MAX_LINES = 2000");
        }
      } finally {
        scratch.dispose();
      }
    }
  }, 30_000);

  test("sources: 64 read and map cleanly, the 65th is skipped naming the constant without being read", async () => {
    for (const count of [64, 65]) {
      const scratch = tree(`sources-${count}`);
      try {
        if (count === 64) {
          materialize(scratch, countFixtureA());
        } else {
          materialize(scratch, countFixtureB());
        }
        const result = await run(scratch, ["migrate", "legacy", "--json"]);
        if (count === 64) {
          expect(result.exitCode).toBe(0);
        } else {
          expect(result.exitCode).toBe(1);
          expect(result.error?.summary).toContain("PROVIDER_MIGRATE_MAX_SOURCES = 64");
          expect(result.counts.reads).not.toContain(join(scratch.profilesDir, "p064.sh"));
        }
      } finally {
        scratch.dispose();
      }
    }
  }, 30_000);

  test("a directory where a file is expected and an unreadable file refuse unreadable-source", async () => {
    const directoryArm = tree("unreadable-dir");
    try {
      const result = await run(directoryArm, [
        "migrate",
        "legacy",
        "--hook",
        directoryArm.root,
        "--json",
      ]);
      expect(result.exitCode).toBe(1);
      expect(result.error?.summary).toContain("unreadable-source");
    } finally {
      directoryArm.dispose();
    }
    const unreadableArm = tree("unreadable-file");
    try {
      unreadableArm.write(join(unreadableArm.profilesDir, "zai.sh"), VALID);
      const result = await run(unreadableArm, ["migrate", "legacy", "--json"], {
        failRead: join(unreadableArm.profilesDir, "zai.sh"),
      });
      expect(result.exitCode).toBe(1);
      expect(result.error?.summary).toContain("unreadable-source");
      expect(result.counts.reads).toEqual([]);
    } finally {
      unreadableArm.dispose();
    }
  }, 30_000);
});

/* -------------------------------- TC-MIG-012 ----------------------------- */

describe("TC-MIG-012 identical source bytes produce byte-identical output", () => {
  test("three runs over two trees built in different orders agree byte for byte", async () => {
    const first = tree("order-a");
    const second = tree("order-b");
    try {
      const files: readonly [string, string][] = [
        ["a.sh", "ADOS_ZAI_PEAK_START_UTC=21600\n"],
        ["b.sh", "OC_ADOS_MODEL_PROFILE=balanced\n"],
      ];
      for (const [name, text] of files) first.write(join(first.profilesDir, name), text);
      for (const [name, text] of [...files].reverse())
        second.write(join(second.profilesDir, name), text);
      first.write(first.hookPath, "ADOS_ZAI_BUFFER_SECONDS=1800\n");
      second.write(second.hookPath, "ADOS_ZAI_BUFFER_SECONDS=1800\n");
      const runs = [first, first, second].map((scratch, index) => ({
        index,
        scratch,
      }));
      const outputs: string[] = [];
      for (const { scratch, index } of runs) {
        const result = await run(scratch, ["migrate", "legacy", "--json"]);
        expect(result.exitCode, String(index)).toBe(0);
        outputs.push(proposalOf(result).replaceAll(scratch.root, "<root>"));
      }
      // The same tree replayed twice is byte-identical; a second tree with the
      // same relative layout built in the opposite order differs only by its
      // absolute root, so directory iteration order is not an input.
      expect(outputs[1]).toBe(outputs[0].replaceAll(first.root, "<root>"));
      const normalizedSecond = outputs[2] ?? "";
      expect(normalizedSecond).toBe((outputs[0] ?? "").replaceAll(first.root, "<root>"));
    } finally {
      first.dispose();
      second.dispose();
    }
  }, 30_000);
});

/* -------------------------------- TC-MIG-013 ----------------------------- */

describe("TC-MIG-013 the shipped hook refuses as a construct with the documented remedy", () => {
  test("the hook copy refuses shell-construct naming the file and line; a declarative twin is accepted", async () => {
    const scratch = tree("shipped-hook");
    try {
      const digest = (): string =>
        createHash("sha256").update(readFileSync(SHIPPED_HOOK)).digest("hex");
      const before = digest();
      const copy = join(scratch.root, "hook-copy.sh");
      writeFileSync(copy, readFileSync(SHIPPED_HOOK));
      const result = await run(scratch, ["migrate", "legacy", "--hook", copy, "--json"]);
      expect(result.exitCode).toBe(1);
      expect(result.error?.summary).toContain("shell-construct");
      expect(result.error?.summary).toContain(copy);
      const offending = readFileSync(copy, "utf8")
        .split("\n")
        .findIndex((line) => {
          const trimmed = line.trim();
          if (trimmed.length === 0 || trimmed.startsWith("#")) return false;
          return !/^(?:export\s+)?[A-Za-z_][A-Za-z0-9_]*=[^\s$`;&|()<>[\]{}~\\*?]*$/u.test(trimmed);
        });
      expect(result.error?.summary).toContain(`at line ${offending + 1}`);
      expect(digest()).toBe(before);

      const twin = join(scratch.root, "declarative-twin.sh");
      writeFileSync(
        twin,
        `${[
          "ADOS_ZAI_PEAK_START_UTC=21600",
          "ADOS_ZAI_PEAK_END_UTC=36000",
          "ADOS_ZAI_BUFFER_SECONDS=7200",
          "ADOS_ZAI_MAX_SLEEP_LOOPS=24",
          "ADOS_ZAI_QUOTA_DISABLED=1",
          "ZAI_API_KEY=sk-live-canary",
        ].join("\n")}\n`,
      );
      const accepted = await run(scratch, ["migrate", "legacy", "--hook", twin, "--json"]);
      expect(accepted.exitCode).toBe(0);
      expect(proposalOf(accepted)).toContain("startSecondsOfDay: 21600");
      expect(digest()).toBe(before);
    } finally {
      scratch.dispose();
    }
  }, 30_000);
});

/* -------------------------------- TC-MIG-015 ----------------------------- */

describe("TC-MIG-015 no legacy file is written, moved, or deleted", () => {
  test("every arm leaves every legacy path's mode, mtime and digest unchanged", async () => {
    const scratch = tree("legacy-untouched");
    try {
      scratch.write(join(scratch.profilesDir, "zai.sh"), VALID);
      scratch.write(scratch.hookPath, "ADOS_ZAI_BUFFER_SECONDS=1800\n");
      scratch.write(join(scratch.profilesDir, "bad.sh"), "foo() {\n  echo hi\n}\n");
      chmodSync(scratch.hookPath, 0o640);
      const before = treeSnapshot(join(scratch.home, PRIOR_DIR));
      for (const argv of [
        ["migrate", "legacy", "--json"],
        ["migrate", "legacy", "--write", "--json"],
        ["migrate", "legacy", "--profiles-dir", scratch.profilesDir, "--json"],
      ]) {
        await run(scratch, argv);
        expect(treeSnapshot(join(scratch.home, PRIOR_DIR)), argv.join(" ")).toEqual(before);
      }
    } finally {
      scratch.dispose();
    }
  }, 30_000);
});

/**
 * GH-350 NB2 (review remediation) — the closed refusal set carries the typed
 * `no-checkout` reason, and the write-path helper builds it through the same
 * `refusal` shape as every other reason.
 */
describe("GH-350 NB2 the migration refusal set is closed and nine-strong", () => {
  test("the declared reasons are exactly the nine the specification carries", async () => {
    const { PROVIDER_MIGRATE_REFUSAL_REASONS } = await import(
      "../../packages/core/src/provider/migrate"
    );
    expect([...PROVIDER_MIGRATE_REFUSAL_REASONS]).toEqual([
      "no-source",
      "unreadable-source",
      "oversized-source",
      "shell-construct",
      "dynamic-value",
      "target-exists",
      "proposal-invalid",
      "no-checkout",
      "no-mappable-source",
    ]);
    expect(new Set(PROVIDER_MIGRATE_REFUSAL_REASONS).size).toBe(9);
  }, 30_000);

  test("the write-path helper names the reason, the cwd, and the remedy", async () => {
    const { providerMigrateNoCheckoutRefusal, providerMigrateRefusalSummary } = await import(
      "../../packages/core/src/provider/migrate"
    );
    const refusal = providerMigrateNoCheckoutRefusal("/scratch/outside");
    expect(refusal.reason).toBe("no-checkout");
    expect(refusal.source).toBe("/scratch/outside");
    const summary = providerMigrateRefusalSummary(refusal);
    expect(summary).toContain("(no-checkout)");
    expect(summary).toContain("/scratch/outside");
    expect(summary).toContain("run the write inside a checkout");
    expect(summary).not.toContain("--project-root");
  }, 30_000);
});

/* --------------------------- GH-375 per-source verdict -------------------- */

const proposalBody = (text: string): string =>
  text
    .split("\n")
    .filter((line) => !line.startsWith("#") && !line.startsWith("$schema"))
    .join("\n");

const exitRows = (result: Run): readonly SourceRow[] =>
  sourcesOf(result).filter((row) => row.state === "skipped");

describe("GH-375 TC-MIG-016 the mixed directory maps every static file", () => {
  test("one dynamic file costs no static one; the skip is identical at first, middle and last", async () => {
    const surfaces: string[] = [];
    const mappedSets: string[] = [];
    for (const variant of mixedVariants) {
      const scratch = tree(`gh375-mixed-${variant}`);
      try {
        materialize(scratch, mixedDirectory(variant));
        const result = await run(scratch, ["migrate", "legacy", "--json"]);
        expect(result.exitCode, variant).toBe(1);
        expect(result.error, variant).toBeUndefined();
        const rows = sourcesOf(result);
        const skipped = exitRows(result);
        expect(skipped, variant).toHaveLength(1);
        expect(skipped[0]?.path, variant).toBe(join(scratch.profilesDir, variant));
        expect(skipped[0]?.reason, variant).toBe("dynamic-value");
        expect(skipped[0]?.line, variant).toBe(11);
        expect(rows.find((row) => row.kind === "hook")?.state, variant).toBe("absent");
        expect(
          rows.filter((row) => row.state === "read"),
          variant,
        ).toHaveLength(3);
        expect(result.stdout, variant).not.toContain(MIXED_MARKER);
        expect(result.stderr, variant).not.toContain(MIXED_MARKER);
        mappedSets.push(JSON.stringify(mappedOf(result)));
        const proposal = normalized(
          { ...result, stdout: proposalOf(result) } as Run,
          scratch,
          variant,
        );
        surfaces.push(proposal);
        const human = await run(scratch, ["migrate", "legacy"]);
        const skipLines = human.stderr
          .split("\n")
          .filter((line) => line.startsWith("migrate skipped:"));
        expect(skipLines, variant).toHaveLength(1);
        expect(skipLines[0], variant).toBe(
          `migrate skipped: ${join(scratch.profilesDir, variant)}: dynamic-value at line 11`,
        );
      } finally {
        scratch.dispose();
      }
    }
    expect(new Set(mappedSets).size).toBe(1);
    expect(new Set(surfaces).size).toBe(1);
  }, 30_000);
});

describe("GH-375 TC-MIG-017 removing the skip changes nothing else", () => {
  test("the mapped entries and provider branch are identical across mixed, control and both reasons", async () => {
    const bodies: string[] = [];
    const mappedSets: string[] = [];
    const runTree = async (label: string, files: Readonly<Record<string, string>>) => {
      const scratch = tree(`gh375-control-${label}`);
      try {
        materialize(scratch, files);
        const result = await run(scratch, ["migrate", "legacy", "--json"]);
        bodies.push(proposalBody(proposalOf(result)));
        mappedSets.push(JSON.stringify(mappedOf(result)));
        return result;
      } finally {
        scratch.dispose();
      }
    };
    const mixed = await runTree("mixed", mixedDirectory("m-dynamic.sh"));
    expect(mixed.exitCode).toBe(1);
    const control = await runTree("control", mixedControl());
    expect(control.exitCode).toBe(0);
    const dynamic = await runTree("dynamic", {
      ...mixedControl(),
      "m-dynamic.sh": reasonVariant("dynamic-value"),
    });
    const shell = await runTree("shell", {
      ...mixedControl(),
      "m-dynamic.sh": reasonVariant("shell-construct"),
    });
    expect(new Set(mappedSets).size).toBe(1);
    expect(new Set(bodies).size).toBe(1);
    expect(exitRows(dynamic)[0]?.reason).toBe("dynamic-value");
    expect(exitRows(shell)[0]?.reason).toBe("shell-construct");
  }, 30_000);
});

describe("GH-375 TC-MIG-018 exactly one verdict row per selected source", () => {
  test("rows partition into read and absent, are unique and ordered, and counts agree", async () => {
    const mixedTree = tree("gh375-rows-mixed");
    const hookTree = tree("gh375-rows-hook");
    const emptyTree = tree("gh375-rows-empty");
    try {
      materialize(mixedTree, mixedDirectory("a-dynamic.sh"));
      materialize(hookTree, { "a.sh": "ADOS_ZAI_PEAK_START_UTC=21600\n" });
      hookTree.write(hookTree.hookPath, staticHook());
      const mixed = await run(mixedTree, ["migrate", "legacy", "--json"]);
      const withHook = await run(hookTree, ["migrate", "legacy", "--json"]);
      const expectations = [
        { result: mixed, read: 3, skipped: 1, absent: 1 },
        { result: withHook, read: 2, skipped: 0, absent: 0 },
      ];
      for (const { result, read, skipped, absent } of expectations) {
        const rows = sourcesOf(result);
        // Row count is the selected present sources plus the absent-kind rows,
        // and the three disjoint counts sum to it (not a tautology of state).
        expect(rows).toHaveLength(read + skipped + absent);
        expect(rows.filter((row) => row.state === "read")).toHaveLength(read);
        expect(rows.filter((row) => row.state === "skipped")).toHaveLength(skipped);
        expect(rows.filter((row) => row.state === "absent")).toHaveLength(absent);
        expect(new Set(rows.map((row) => row.path)).size).toBe(rows.length);
        for (const row of rows) {
          if (row.state === "skipped") expect(row.reason).toBeDefined();
          else expect(row.reason).toBeUndefined();
          if (row.state === "read") expect(typeof row.bytes).toBe("number");
        }
        const report = reportOf(result);
        expect(Object.keys(report).sort()).toEqual(["mapped", "sources", "unmapped"]);
        expect(report.skipped).toBeUndefined();
      }
      const ordered = sourcesOf(withHook).map((row) => row.path);
      expect(ordered[ordered.length - 1]).toBe(hookTree.hookPath);
      const empty = await run(emptyTree, ["migrate", "legacy", "--json"]);
      expect(empty.exitCode).toBe(1);
      expect(empty.error?.code).toBe("provider.migrate.refused");
      expect(empty.error?.summary).toContain("no-source");
      expect(empty.data).toBeUndefined();
    } finally {
      mixedTree.dispose();
      hookTree.dispose();
      emptyTree.dispose();
    }
  }, 30_000);
});

describe("GH-375 TC-MIG-019 a clean verdict exits 0 and names every source", () => {
  test("two static files and no hook; then a static hook arm", async () => {
    const scratch = tree("gh375-clean");
    const withHook = tree("gh375-clean-hook");
    try {
      materialize(scratch, {
        "a.sh": "ADOS_ZAI_PEAK_START_UTC=21600\n",
        "b.sh": "ADOS_ZAI_BUFFER_SECONDS=7200\n",
      });
      const result = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(result.exitCode).toBe(0);
      expect(result.error).toBeUndefined();
      expect(exitRows(result)).toHaveLength(0);
      expect(result.stderr).not.toContain("migrate skipped:");
      expect(sourcesOf(result).filter((row) => row.state === "read")).toHaveLength(2);
      expect(sourcesOf(result).find((row) => row.kind === "hook")?.state).toBe("absent");
      const proposal = proposalOf(result);
      expect(proposal).toContain(join(scratch.profilesDir, "a.sh"));
      expect(proposal).toContain(join(scratch.profilesDir, "b.sh"));
      expect(proposal).not.toContain(`# sources read: ${scratch.profilesDir}\n`);

      materialize(withHook, { "a.sh": "ADOS_ZAI_PEAK_START_UTC=21600\n" });
      withHook.write(withHook.hookPath, staticHook());
      const hooked = await run(withHook, ["migrate", "legacy", "--json"]);
      expect(hooked.exitCode).toBe(0);
      expect(sourcesOf(hooked).find((row) => row.kind === "hook")?.state).toBe("read");
    } finally {
      scratch.dispose();
      withHook.dispose();
    }
  }, 30_000);
});

describe("GH-375 TC-MIG-020 a partial verdict is data at exit 1 with no error identity", () => {
  test("the mixed tree exits 1 with data; the control exits 0; the summary names the counts and skip", async () => {
    const scratch = tree("gh375-partial");
    const control = tree("gh375-partial-control");
    try {
      materialize(scratch, mixedDirectory("a-dynamic.sh"));
      materialize(control, mixedControl());
      const result = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(result.exitCode).toBe(1);
      expect(result.error).toBeUndefined();
      expect(result.data?.proposal).toBeDefined();
      expect(result.data?.report).toBeDefined();
      const human = await run(scratch, ["migrate", "legacy"]);
      expect(human.exitCode).toBe(1);
      expect(human.stderr).toContain("migrate legacy partial:");
      expect(human.stderr).toContain("migrate skipped:");
      expect(human.stderr).toContain("dynamic-value at line 11");
      const clean = await run(control, ["migrate", "legacy", "--json"]);
      expect(clean.exitCode).toBe(0);
    } finally {
      scratch.dispose();
      control.dispose();
    }
  }, 30_000);
});

describe("GH-375 TC-MIG-021 a total refusal with nothing admitted is no-mappable-source", () => {
  test("names every skipped source, emits no proposal, writes nothing", async () => {
    const scratch = tree("gh375-refusal-none");
    try {
      materialize(scratch, {
        "a.sh": reasonVariant("dynamic-value"),
        "b.sh": reasonVariant("shell-construct"),
      });
      const before = treeSnapshot(scratch.root);
      const result = await run(scratch, ["migrate", "legacy", "--write", "--json"]);
      expect(result.exitCode).toBe(1);
      expect(result.error?.code).toBe("provider.migrate.refused");
      const summary = String(result.error?.summary);
      expect(summary).toContain("no-mappable-source");
      expect(summary).toContain("2 selected sources");
      expect(summary).toContain(join(scratch.profilesDir, "a.sh"));
      expect(summary).toContain(join(scratch.profilesDir, "b.sh"));
      expect(summary).toContain("dynamic-value at line 11");
      expect(summary).toContain("shell-construct at line 11");
      expect(result.data).toBeUndefined();
      expect(result.stdout).not.toContain("provider:");
      expect(treeSnapshot(scratch.root)).toEqual(before);
      expect(existsSync(join(scratch.repo, CONFIG_DIR))).toBe(false);
    } finally {
      scratch.dispose();
    }
  }, 30_000);
});

describe("GH-375 TC-MIG-022 the all-unmapped refusal names every admitted source and name", () => {
  test("one admitted all-unmapped source, then two admitted plus a skip, then a zero-assignment source", async () => {
    const armA = tree("gh375-unmapped-a");
    const armB = tree("gh375-unmapped-b");
    const armC = tree("gh375-unmapped-c");
    try {
      materialize(armA, { "a.sh": "ADOS_HOOK_AGENT=pm\n" });
      const resultA = await run(armA, ["migrate", "legacy", "--json"]);
      expect(resultA.exitCode).toBe(1);
      const summaryA = String(resultA.error?.summary);
      expect(summaryA).toContain("no-mappable-source");
      expect(summaryA).toContain("1 admitted source, none mappable");
      expect(summaryA).toContain(join(armA.profilesDir, "a.sh"));
      expect(summaryA).toContain("ADOS_HOOK_AGENT");
      expect(resultA.data).toBeUndefined();

      materialize(armB, {
        "a.sh": "ADOS_HOOK_AGENT=pm\n",
        "b.sh": "OC_ADOS_AGENT_X_MODEL=some/model\n",
        "c.sh": reasonVariant("dynamic-value"),
      });
      const resultB = await run(armB, ["migrate", "legacy", "--json"]);
      const summaryB = String(resultB.error?.summary);
      expect(summaryB).toContain("2 admitted sources, none mappable");
      for (const name of ["a.sh", "b.sh", "c.sh"]) {
        expect(summaryB).toContain(join(armB.profilesDir, name));
      }
      expect(summaryB).toContain("ADOS_HOOK_AGENT");
      expect(summaryB).toContain("OC_ADOS_AGENT_X_MODEL");
      expect(summaryB).toContain("dynamic-value at line 11");
      expect(resultB.stdout).not.toContain("some/model");

      // Arm C: an admitted source that declares no assignment is named, not
      // silently omitted, and the detail carries no dangling or empty separator.
      materialize(armC, {
        "empty.sh": "# only comments\n\n",
        "unmapped.sh": "ADOS_HOOK_AGENT=pm\n",
      });
      const resultC = await run(armC, ["migrate", "legacy", "--json"]);
      expect(resultC.exitCode).toBe(1);
      const summaryC = String(resultC.error?.summary);
      expect(summaryC).toContain("no-mappable-source");
      expect(summaryC).toContain(join(armC.profilesDir, "empty.sh"));
      expect(summaryC).toContain("declares no mappable name");
      expect(summaryC).not.toMatch(/;\s*;/u);
      expect(summaryC).not.toMatch(/;\s*$/u);
      expect(summaryC).not.toContain(";;");
      const humanC = await run(armC, ["migrate", "legacy"]);
      expect(humanC.stderr).toContain("declares no mappable name");
    } finally {
      armA.dispose();
      armB.dispose();
      armC.dispose();
    }
  }, 30_000);
});

describe("GH-375 TC-MIG-023 --file reads two of four and never lists the directory", () => {
  test("only named files are read, and reordered/repeated flags are byte-identical", async () => {
    const scratch = tree("gh375-selection");
    const control = tree("gh375-selection-control");
    try {
      materialize(scratch, SELECTION_FILES);
      materialize(control, SELECTION_CONTROL);
      const named = await run(scratch, [
        "migrate",
        "legacy",
        "--profiles-dir",
        scratch.profilesDir,
        "--file",
        "b.sh",
        "--file",
        "d.sh",
        "--json",
      ]);
      expect(named.exitCode).toBe(0);
      expect(named.counts.lists).toEqual([]);
      const readProfiles = named.counts.reads.filter((path) => path.includes(scratch.profilesDir));
      expect(readProfiles.sort()).toEqual([
        join(scratch.profilesDir, "b.sh"),
        join(scratch.profilesDir, "d.sh"),
      ]);
      expect(sourcesOf(named).filter((row) => row.kind === "profiles")).toHaveLength(2);
      const controlRun = await run(control, ["migrate", "legacy", "--json"]);
      expect(JSON.stringify(mappedOf(named))).toBe(JSON.stringify(mappedOf(controlRun)));
      const repeated = await run(scratch, [
        "migrate",
        "legacy",
        "--profiles-dir",
        scratch.profilesDir,
        "--file",
        "d.sh",
        "--file",
        "b.sh",
        "--file",
        "d.sh",
        "--json",
      ]);
      expect(repeated.stdout).toBe(named.stdout);
      expect(repeated.stderr).toBe(named.stderr);
      expect(repeated.counts.reads.filter((path) => path.endsWith("b.sh"))).toHaveLength(1);
    } finally {
      scratch.dispose();
      control.dispose();
    }
  }, 30_000);
});

describe("GH-375 TC-MIG-024 selection containment refuses non-basenames before the filesystem", () => {
  test("separator, .., absolute and non-.sh values are refused with zero operations", async () => {
    const scratch = tree("gh375-containment");
    try {
      materialize(scratch, SELECTION_FILES);
      for (const value of ["../x.sh", "a/b.sh", "/tmp/x.sh", "foo"]) {
        const result = await run(scratch, [
          "migrate",
          "legacy",
          "--profiles-dir",
          scratch.profilesDir,
          "--file",
          value,
          "--json",
        ]);
        expect(result.exitCode, value).toBe(1);
        expect(result.error?.code, value).toBe("input.value.rejected");
        expect(String(result.error?.summary), value).toContain(
          'migrate legacy --file takes a bare .sh basename; a separator, ".." or an absolute path is refused',
        );
        expect(result.counts.reads, value).toEqual([]);
        expect(result.counts.lists, value).toEqual([]);
        expect(result.counts.exists, value).toEqual([]);
      }
    } finally {
      scratch.dispose();
    }
  }, 30_000);

  test("a symlink inside the directory is followed as placed, and never selects the hook", async () => {
    const scratch = tree("gh375-symlink");
    try {
      const elsewhere = join(scratch.root, "elsewhere");
      scratch.write(join(elsewhere, "linked.sh"), "ADOS_ZAI_PEAK_START_UTC=21600\n");
      mkdirSync(scratch.profilesDir, { recursive: true });
      symlinkSync(join(elsewhere, "linked.sh"), join(scratch.profilesDir, "linked.sh"));
      const discovered = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(discovered.exitCode).toBe(0);
      expect(discovered.counts.reads).toContain(join(scratch.profilesDir, "linked.sh"));
      expect(proposalOf(discovered)).toContain("startSecondsOfDay: 21600");
      const named = await run(scratch, [
        "migrate",
        "legacy",
        "--profiles-dir",
        scratch.profilesDir,
        "--file",
        "linked.sh",
        "--json",
      ]);
      expect(named.exitCode).toBe(0);
      expect(named.counts.lists).toEqual([]);
      expect(named.counts.reads).toContain(join(scratch.profilesDir, "linked.sh"));
      const escapeAttempt = await run(scratch, [
        "migrate",
        "legacy",
        "--file",
        "../elsewhere/linked.sh",
        "--json",
      ]);
      expect(escapeAttempt.error?.code).toBe("input.value.rejected");
    } finally {
      scratch.dispose();
    }
  }, 30_000);
});

describe("GH-375 TC-MIG-025 named absent and unreadable files skip by name", () => {
  test("a present, an absent and an unreadable name are classified independently", async () => {
    const scratch = tree("gh375-named");
    try {
      scratch.write(join(scratch.profilesDir, "present.sh"), "ADOS_ZAI_PEAK_START_UTC=21600\n");
      scratch.write(scratch.hookPath, "ADOS_ZAI_BUFFER_SECONDS=7200\n");
      mkdirSync(join(scratch.profilesDir, "unreadable.sh"), { recursive: true });
      const result = await run(scratch, [
        "migrate",
        "legacy",
        "--profiles-dir",
        scratch.profilesDir,
        "--file",
        "present.sh",
        "--file",
        "absent.sh",
        "--file",
        "unreadable.sh",
        "--json",
      ]);
      expect(result.exitCode).toBe(1);
      const rows = sourcesOf(result);
      expect(rows.find((row) => row.path.endsWith("present.sh"))?.state).toBe("read");
      const absent = rows.find((row) => row.path.endsWith("absent.sh"));
      expect(absent?.state).toBe("skipped");
      expect(absent?.reason).toBe("no-source");
      expect(absent?.line).toBeUndefined();
      const unreadable = rows.find((row) => row.path.endsWith("unreadable.sh"));
      expect(unreadable?.reason).toBe("unreadable-source");
      expect(rows.find((row) => row.kind === "hook")?.state).toBe("read");
      expect(mappedOf(result).some((entry) => entry.name === "ADOS_ZAI_PEAK_START_UTC")).toBe(true);

      const absentHook = await run(scratch, [
        "migrate",
        "legacy",
        "--profiles-dir",
        scratch.profilesDir,
        "--file",
        "present.sh",
        "--hook",
        join(scratch.root, "no-hook"),
        "--json",
      ]);
      expect(sourcesOf(absentHook).find((row) => row.kind === "hook")?.state).toBe("absent");
    } finally {
      scratch.dispose();
    }
  }, 30_000);

  test("a declared but missing directory and the all-named-absent set are no-mappable-source", async () => {
    const scratch = tree("gh375-named-refusal");
    try {
      const missing = join(scratch.root, "missing-profiles");
      const result = await run(scratch, [
        "migrate",
        "legacy",
        "--profiles-dir",
        missing,
        "--file",
        "a.sh",
        "--file",
        "b.sh",
        "--hook",
        join(scratch.root, "no-hook"),
        "--json",
      ]);
      expect(result.exitCode).toBe(1);
      const summary = String(result.error?.summary);
      expect(summary).toContain("no-mappable-source");
      expect(summary).toContain(join(missing, "a.sh"));
      expect(summary).toContain(join(missing, "b.sh"));
      expect(result.data).toBeUndefined();

      scratch.write(join(scratch.profilesDir, "present.sh"), "ADOS_ZAI_PEAK_START_UTC=21600\n");
      const everyAbsent = await run(scratch, [
        "migrate",
        "legacy",
        "--profiles-dir",
        scratch.profilesDir,
        "--file",
        "absent.sh",
        "--file",
        "missing.sh",
        "--hook",
        join(scratch.root, "no-hook"),
        "--json",
      ]);
      const absentSummary = String(everyAbsent.error?.summary);
      expect(absentSummary).toContain("no-mappable-source");
      expect(absentSummary).not.toContain("refused (no-source)");
      expect(absentSummary).toContain("absent.sh");
      expect(absentSummary).toContain("missing.sh");
    } finally {
      scratch.dispose();
    }
  }, 30_000);

  test("no prior identity names each file under its bare basename inside the summary", async () => {
    const scratch = tree("gh375-named-noprior");
    try {
      const result = await run(
        scratch,
        ["migrate", "legacy", "--file", "a.sh", "--file", "b.sh", "--json"],
        { withoutPrior: true },
      );
      const summary = String(result.error?.summary);
      expect(summary).toContain("no-mappable-source");
      expect(summary).toContain("a.sh");
      expect(summary).toContain("b.sh");
      expect(summary).toContain("profiles directory is not declared");
      expect(summary).not.toContain(scratch.profilesDir);
    } finally {
      scratch.dispose();
    }
  }, 30_000);

  test("no prior identity with an admitted hook keeps the notice on a partial verdict", async () => {
    const scratch = tree("gh375-named-noprior-partial");
    try {
      const hook = join(scratch.root, "static-hook.sh");
      scratch.write(hook, "ADOS_ZAI_BUFFER_SECONDS=7200\n");
      const result = await run(
        scratch,
        ["migrate", "legacy", "--file", "a.sh", "--hook", hook, "--json"],
        { withoutPrior: true },
      );
      expect(result.exitCode).toBe(1);
      expect(result.error).toBeUndefined();
      expect(result.data).toBeDefined();
      const rows = sourcesOf(result);
      expect(rows.find((row) => row.path.endsWith("a.sh"))?.state).toBe("skipped");
      expect(rows.find((row) => row.kind === "hook")?.state).toBe("read");
      expect(result.stderr).toContain("the legacy profiles directory is not declared");
    } finally {
      scratch.dispose();
    }
  }, 30_000);
});

describe("GH-375 TC-MIG-026 the shipped hook's shape is refused as a construct", () => {
  test("75,217 bytes / 1,672 lines / line 133 is shell-construct and never size", async () => {
    const scratch = tree("gh375-hook-shape");
    try {
      const shape = hookShape();
      expect(Buffer.byteLength(shape, "utf8")).toBe(HOOK_BYTES);
      expect(shape.split("\n").length - 1).toBe(HOOK_LINES);
      const hookPath = join(scratch.root, "hook-shape.sh");
      writeFileSync(hookPath, shape);
      const result = await run(scratch, [
        "migrate",
        "legacy",
        "--profiles-dir",
        join(scratch.root, "absent-profiles"),
        "--hook",
        hookPath,
        "--json",
      ]);
      expect(result.exitCode).toBe(1);
      const summary = String(result.error?.summary);
      expect(summary).toContain("no-mappable-source");
      expect(summary).toContain(hookPath);
      expect(summary).toContain("shell-construct");
      expect(summary).toContain(`at line ${HOOK_FIRST_OFFENDING_LINE}`);
      expect(summary).not.toContain("oversized-source");
      expect(summary).not.toContain("262144");
      expect(result.stdout).not.toContain(HOOK_MARKER);
      expect(result.stderr).not.toContain(HOOK_MARKER);
      expect(result.data).toBeUndefined();
      expect(result.counts.reads.filter((path) => path === hookPath)).toHaveLength(1);

      const twin = join(scratch.root, "twin.sh");
      writeFileSync(twin, hookDeclarativeTwin());
      const accepted = await run(scratch, [
        "migrate",
        "legacy",
        "--profiles-dir",
        join(scratch.root, "absent-profiles"),
        "--hook",
        twin,
        "--json",
      ]);
      expect(accepted.exitCode).toBe(0);

      const large = join(scratch.root, "large-static.sh");
      writeFileSync(large, largeStaticFixture());
      const largeRun = await run(scratch, [
        "migrate",
        "legacy",
        "--profiles-dir",
        join(scratch.root, "absent-profiles"),
        "--hook",
        large,
        "--json",
      ]);
      expect(largeRun.exitCode).toBe(0);
    } finally {
      scratch.dispose();
    }
  }, 30_000);
});

describe("GH-375 TC-MIG-027 cap edges, the 65th source, and no bound flag", () => {
  test("byte and line edges are admitted or skipped naming the bound", async () => {
    for (const bytes of [262143, 262144, 262145]) {
      const scratch = tree(`gh375-bytes-${bytes}`);
      try {
        scratch.write(join(scratch.profilesDir, "zai.sh"), paddedBytes(bytes));
        const result = await run(scratch, ["migrate", "legacy", "--json"]);
        if (bytes <= 262144) {
          expect(result.exitCode, String(bytes)).toBe(0);
          expect(mappedOf(result).some((entry) => entry.name === "ADOS_ZAI_MAX_SLEEP_LOOPS")).toBe(
            true,
          );
        } else {
          expect(result.exitCode).toBe(1);
          expect(String(result.error?.summary)).toContain(
            `is 262145 bytes; PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 262144`,
          );
          expect(result.stdout).not.toContain(BOUND_MARKER);
        }
      } finally {
        scratch.dispose();
      }
    }
    for (const lines of [1999, 2000, 2001]) {
      const scratch = tree(`gh375-lines-${lines}`);
      try {
        scratch.write(join(scratch.profilesDir, "zai.sh"), paddedLines(lines));
        const result = await run(scratch, ["migrate", "legacy", "--json"]);
        if (lines <= 2000) expect(result.exitCode, String(lines)).toBe(0);
        else
          expect(String(result.error?.summary)).toContain(
            "PROVIDER_MIGRATE_SOURCE_MAX_LINES = 2000",
          );
      } finally {
        scratch.dispose();
      }
    }
  }, 30_000);

  test("fixture A is clean at 64, fixture B refuses at 65, and the count skips are not read", async () => {
    const clean = tree("gh375-count-a");
    const refuse = tree("gh375-count-b");
    try {
      materialize(clean, countFixtureA());
      const cleanRun = await run(clean, ["migrate", "legacy", "--json"]);
      expect(cleanRun.exitCode).toBe(0);
      expect(sourcesOf(cleanRun).filter((row) => row.state === "read")).toHaveLength(64);
      expect(
        mappedOf(cleanRun).filter((entry) => entry.name === "ADOS_ZAI_MAX_SLEEP_LOOPS"),
      ).toHaveLength(1);

      materialize(refuse, countFixtureB());
      const sixtyFive = join(refuse.profilesDir, "p064.sh");
      const refuseRun = await run(refuse, ["migrate", "legacy", "--json"]);
      expect(refuseRun.exitCode).toBe(1);
      const summary = String(refuseRun.error?.summary);
      expect(summary).toContain("no-mappable-source");
      expect(summary).toContain(sixtyFive);
      expect(summary).toContain("PROVIDER_MIGRATE_MAX_SOURCES = 64");
      expect(refuseRun.counts.reads).not.toContain(sixtyFive);
      expect(refuseRun.data).toBeUndefined();
    } finally {
      clean.dispose();
      refuse.dispose();
    }
  }, 30_000);

  test("a 64-plus-hook run is partial and the 65-plus-hook refusal names both count skips", async () => {
    const plusHook = tree("gh375-count-c");
    const refusePlusHook = tree("gh375-count-d");
    try {
      materialize(plusHook, countFixtureA());
      plusHook.write(plusHook.hookPath, staticHook());
      const partial = await run(plusHook, ["migrate", "legacy", "--json"]);
      expect(partial.exitCode).toBe(1);
      const hookRow = sourcesOf(partial).find((row) => row.kind === "hook");
      expect(hookRow?.state).toBe("skipped");
      expect(hookRow?.reason).toBe("oversized-source");
      expect(partial.counts.reads).not.toContain(plusHook.hookPath);

      materialize(refusePlusHook, countFixtureB());
      refusePlusHook.write(refusePlusHook.hookPath, staticHook());
      const refused = await run(refusePlusHook, ["migrate", "legacy", "--json"]);
      const summary = String(refused.error?.summary);
      expect(summary).toContain(join(refusePlusHook.profilesDir, "p064.sh"));
      expect(summary).toContain(refusePlusHook.hookPath);
      expect(refused.counts.reads).not.toContain(join(refusePlusHook.profilesDir, "p064.sh"));
      expect(refused.counts.reads).not.toContain(refusePlusHook.hookPath);
    } finally {
      plusHook.dispose();
      refusePlusHook.dispose();
    }
  }, 30_000);

  test("every bound-shaped flag is an invocation refusal", async () => {
    const scratch = tree("gh375-bound-flags");
    try {
      for (const flag of ["--max-bytes", "--hook-max-bytes", "--source-max-bytes", "--file-size"]) {
        const result = await run(scratch, ["migrate", "legacy", flag, "999", "--json"]);
        expect(result.exitCode, flag).toBe(1);
        expect(result.error?.code, flag).toBe("fallback.invocation");
        expect(result.stderr, flag).toContain(`unknown flag "${flag}"`);
        expect(result.counts.reads, flag).toEqual([]);
        expect(result.counts.lists, flag).toEqual([]);
        expect(result.data, flag).toBeUndefined();
      }
    } finally {
      scratch.dispose();
    }
  }, 30_000);

  test("a partial over-cap skip names its bound on every surface", async () => {
    const bytesTree = tree("gh375-overcap-bytes");
    const linesTree = tree("gh375-overcap-lines");
    const countTree = tree("gh375-overcap-count");
    const assertOverCapPartial = async (
      scratch: Tree,
      skippedSuffix: string,
      summary: string,
    ): Promise<string> => {
      const machine = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(machine.exitCode).toBe(1);
      expect(machine.error).toBeUndefined();
      const skipped = sourcesOf(machine).filter((row) => row.state === "skipped");
      expect(skipped).toHaveLength(1);
      const row = skipped[0] as SourceRow;
      expect(row.path.endsWith(skippedSuffix)).toBe(true);
      expect(row.reason).toBe("oversized-source");
      expect(row.summary).toBe(summary);
      const human = await run(scratch, ["migrate", "legacy"]);
      const humanLines = human.stderr.split("\n");
      const skipLines = humanLines.filter((line) => line.startsWith("migrate skipped:"));
      expect(skipLines).toHaveLength(1);
      expect(skipLines[0]).toContain(summary);
      const partialLine = humanLines.find((line) => line.startsWith("migrate legacy partial:"));
      expect(partialLine).toContain(summary);
      const proposal = proposalOf(machine);
      const header = proposal.split("\n").find((line) => line.startsWith("# sources skipped:"));
      expect(header).toContain(summary);
      return proposal;
    };
    try {
      // E1: 262,145 bytes beside a mapped source.
      materialize(bytesTree, {
        "map.sh": "ADOS_ZAI_PEAK_START_UTC=21600\n",
        "bytes.sh": paddedBytes(262145),
      });
      const e1Proposal = await assertOverCapPartial(
        bytesTree,
        "bytes.sh",
        "is 262145 bytes; PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 262144",
      );
      const written = await run(bytesTree, ["migrate", "legacy", "--write", "--json"]);
      expect(written.exitCode).toBe(1);
      expect(readFileSync(bytesTree.target, "utf8")).toBe(e1Proposal);
      expect(readFileSync(bytesTree.target, "utf8")).toContain(
        "is 262145 bytes; PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 262144",
      );

      // E2: 2,001 lines beside a mapped source.
      materialize(linesTree, {
        "map.sh": "ADOS_ZAI_PEAK_START_UTC=21600\n",
        "lines.sh": paddedLines(2001),
      });
      await assertOverCapPartial(
        linesTree,
        "lines.sh",
        "is 2001 lines; PROVIDER_MIGRATE_SOURCE_MAX_LINES = 2000",
      );

      // E3: the 65th selected source (a static hook) beside 64 mapped sources.
      materialize(countTree, countFixtureA());
      countTree.write(countTree.hookPath, staticHook());
      await assertOverCapPartial(
        countTree,
        "pre-opencode-iteration",
        "declares more than PROVIDER_MIGRATE_MAX_SOURCES = 64",
      );
      expect(
        sourcesOf(await run(countTree, ["migrate", "legacy", "--json"])).filter(
          (row) => row.state === "read",
        ),
      ).toHaveLength(64);
    } finally {
      bytesTree.dispose();
      linesTree.dispose();
      countTree.dispose();
    }
  }, 30_000);
});

describe("GH-375 TC-MIG-028 execution canaries across all three verdicts", () => {
  test("no canary is created and the recording file is never read", async () => {
    const scratch = tree("gh375-canary");
    try {
      const canaryBase = join(scratch.root, "canary");
      const recording = join(scratch.root, "recording.sh");
      scratch.write(recording, recordingSource());
      scratch.write(join(scratch.profilesDir, "hostile.sh"), hostileSource(canaryBase, recording));
      const skippedOnly = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(skippedOnly.exitCode).toBe(1);
      scratch.write(join(scratch.profilesDir, "static.sh"), "ADOS_ZAI_PEAK_START_UTC=21600\n");
      const partial = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(partial.exitCode).toBe(1);
      expect(partial.data?.proposal).toBeDefined();
      rmSync(join(scratch.profilesDir, "hostile.sh"));
      const clean = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(clean.exitCode).toBe(0);
      for (const suffix of canarySuffixes)
        expect(existsSync(`${canaryBase}${suffix}`), suffix).toBe(false);
      expect(partial.counts.reads).not.toContain(recording);
      expect(skippedOnly.counts.reads).not.toContain(recording);
      const control = `${canaryBase}-control`;
      Bun.spawnSync(["bash", "-c", `touch ${control}`]);
      expect(existsSync(control)).toBe(true);
    } finally {
      scratch.dispose();
    }
  }, 30_000);
});

describe("GH-375 TC-MIG-031 --write on a partial verdict carries the skip in its header", () => {
  test("creates the document with the skipped header and exits 1; create-only stays", async () => {
    const scratch = tree("gh375-write-partial");
    const none = tree("gh375-write-none");
    try {
      materialize(scratch, mixedDirectory("a-dynamic.sh"));
      const result = await run(scratch, ["migrate", "legacy", "--write", "--json"]);
      expect(result.exitCode).toBe(1);
      expect(result.error).toBeUndefined();
      const data = result.data as { proposal: string; report: { writtenPath: string } };
      expect(readFileSync(scratch.target, "utf8")).toBe(data.proposal);
      expect(data.report.writtenPath).toBe(scratch.target);
      const header = data.proposal.split("\n").filter((line) => line.startsWith("#"));
      expect(header.some((line) => line.startsWith("# sources read:"))).toBe(true);
      expect(header.some((line) => line.startsWith("# sources skipped:"))).toBe(true);
      expect(header.some((line) => line.includes("dynamic-value at line 11"))).toBe(true);
      expect(header.some((line) => line.startsWith("# sources absent:"))).toBe(true);
      expect(header.some((line) => line.startsWith("# unmapped names:"))).toBe(true);
      const before = readFileSync(scratch.target, "utf8");
      const again = await run(scratch, ["migrate", "legacy", "--write", "--json"]);
      expect(again.exitCode).toBe(1);
      expect(String(again.error?.summary)).toContain("target-exists");
      expect(readFileSync(scratch.target, "utf8")).toBe(before);

      materialize(none, { "a.sh": "ADOS_HOOK_AGENT=pm\n" });
      const refused = await run(none, ["migrate", "legacy", "--write", "--json"]);
      expect(String(refused.error?.summary)).toContain("no-mappable-source");
      expect(existsSync(join(none.repo, CONFIG_DIR))).toBe(false);
    } finally {
      scratch.dispose();
      none.dispose();
    }
  }, 30_000);
});

describe("GH-375 TC-MIG-032 the verdict in the human stream and in --json", () => {
  const humanLines = (stderr: string): string[] =>
    stderr.split("\n").filter((line) => line.startsWith("migrate "));

  test("clean, partial and total refusal agree across modes", async () => {
    const cleanTree = tree("gh375-verdict-clean");
    const partialTree = tree("gh375-verdict-partial");
    const refusalTree = tree("gh375-verdict-refusal");
    const allUnmappedTree = tree("gh375-verdict-all-unmapped");
    try {
      // Clean: every present source is a `migrate sources:` entry; no skip line.
      materialize(cleanTree, {
        "a.sh": "ADOS_ZAI_PEAK_START_UTC=21600\n",
        "b.sh": "ADOS_ZAI_BUFFER_SECONDS=7200\n",
      });
      const cleanHuman = await run(cleanTree, ["migrate", "legacy"]);
      const cleanJson = await run(cleanTree, ["migrate", "legacy", "--json"]);
      expect(cleanHuman.exitCode).toBe(0);
      expect(cleanJson.exitCode).toBe(0);
      const cleanRows = sourcesOf(cleanJson);
      const cleanLines = humanLines(cleanHuman.stderr);
      const sourcesLine = cleanLines.find((line) => line.startsWith("migrate sources:"));
      expect(sourcesLine).toBeDefined();
      const entries = (sourcesLine as string).slice("migrate sources: ".length).split("; ");
      expect(entries).toHaveLength(cleanRows.length);
      for (const row of cleanRows) {
        expect(entries.some((entry) => entry.includes(row.path))).toBe(true);
      }
      expect(cleanLines.filter((line) => line.startsWith("migrate skipped:"))).toHaveLength(0);
      const cleanMappedLine = cleanLines.find((line) => line.startsWith("migrate mapped:"));
      expect(cleanMappedLine).toBeDefined();
      for (const entry of mappedOf(cleanJson)) {
        expect(cleanMappedLine).toContain(`${entry.name} -> ${entry.target}`);
      }
      expect(cleanLines.find((line) => line.startsWith("migrate unmapped:"))).toBeUndefined();
      expect(cleanLines.find((line) => line.startsWith("migrate wrote:"))).toBeUndefined();

      // Partial: mapped, skipped, a zero-assignment admitted source and a cap skip.
      materialize(partialTree, {
        "a.sh": "ADOS_ZAI_PEAK_START_UTC=21600\nOC_ADOS_AGENT_X_MODEL=some/model\n",
        "dyn.sh": reasonVariant("dynamic-value"),
        "empty.sh": "# only comments\n\n",
      });
      partialTree.write(join(partialTree.profilesDir, "bytes.sh"), paddedBytes(262145));
      const partialHuman = await run(partialTree, ["migrate", "legacy"]);
      const partialJson = await run(partialTree, ["migrate", "legacy", "--json"]);
      expect(partialHuman.exitCode).toBe(1);
      expect(partialJson.exitCode).toBe(1);
      const partialLines = humanLines(partialHuman.stderr);
      const partialRows = sourcesOf(partialJson);
      const skippedRows = partialRows.filter((row) => row.state === "skipped");
      const skippedLines = partialLines.filter((line) => line.startsWith("migrate skipped:"));
      expect(skippedLines).toHaveLength(skippedRows.length);
      for (const row of skippedRows) {
        expect(
          skippedLines.some(
            (line) => line.includes(row.path) && line.includes(row.reason as string),
          ),
        ).toBe(true);
      }
      const partialLine = partialLines.find((line) =>
        line.startsWith("migrate legacy partial:"),
      ) as string;
      expect(partialLine).toBeDefined();
      expect(partialLine).not.toMatch(/;\s*;/u);
      expect(partialLine).not.toMatch(/;\s*$/u);
      const capSummary = "is 262145 bytes; PROVIDER_MIGRATE_SOURCE_MAX_BYTES = 262144";
      const capRow = skippedRows.find((row) => row.path.endsWith("bytes.sh")) as SourceRow;
      expect(capRow.summary).toBe(capSummary);
      const capSkipLine = skippedLines.find((line) => line.includes("bytes.sh")) as string;
      expect(capSkipLine).toContain(capSummary);
      expect(partialLine).toContain(capSummary);
      const partialHeader = proposalOf(partialJson)
        .split("\n")
        .find((line) => line.startsWith("# sources skipped:"));
      expect(partialHeader).toContain(capSummary);
      const partialMappedLine = partialLines.find((line) => line.startsWith("migrate mapped:"));
      expect(partialMappedLine).toBeDefined();
      for (const entry of mappedOf(partialJson)) expect(partialMappedLine).toContain(entry.name);
      const partialUnmappedLine = partialLines.find((line) => line.startsWith("migrate unmapped:"));
      expect(partialUnmappedLine).toBeDefined();
      for (const name of unmappedOf(partialJson)) expect(partialUnmappedLine).toContain(name);

      const partialWrite = await run(partialTree, ["migrate", "legacy", "--write", "--json"]);
      expect(partialWrite.exitCode).toBe(1);
      const wroteLine = humanLines(partialWrite.stderr).find((line) =>
        line.startsWith("migrate wrote:"),
      );
      expect(wroteLine).toContain(partialTree.target);
      const writtenHeader = proposalOf(partialWrite)
        .split("\n")
        .find((line) => line.startsWith("# sources skipped:"));
      expect(writtenHeader).toContain(capSummary);

      // Total refusal: the identity line and exactly one summary line, no family.
      materialize(refusalTree, {
        "a.sh": reasonVariant("dynamic-value"),
        "b.sh": reasonVariant("shell-construct"),
      });
      const refusalHuman = await run(refusalTree, ["migrate", "legacy"]);
      const refusalJson = await run(refusalTree, ["migrate", "legacy", "--json"]);
      expect(refusalHuman.exitCode).toBe(1);
      const refusalLines = refusalHuman.stderr.split("\n").filter((line) => line.length > 0);
      expect(refusalLines[0].endsWith(": provider.migrate.refused")).toBe(true);
      expect(refusalLines.filter((line) => line.startsWith("summary:"))).toHaveLength(1);
      expect(refusalLines.filter((line) => line.startsWith("migrate "))).toHaveLength(0);
      expect(refusalJson.data).toBeUndefined();
      expect(refusalJson.error?.code).toBe("provider.migrate.refused");
      expect(
        refusalJson.stderr.split("\n").filter((line) => line.startsWith("migrate ")),
      ).toHaveLength(0);
      const refusalSummary = String(refusalJson.error?.summary);
      for (const name of ["a.sh", "b.sh"]) {
        expect(refusalSummary).toContain(join(refusalTree.profilesDir, name));
      }
      expect(refusalSummary).toContain("dynamic-value at line 11");
      expect(refusalSummary).toContain("shell-construct at line 11");

      // All-unmapped refusal: every admitted source and unmapped name is named.
      materialize(allUnmappedTree, {
        "u.sh": "ADOS_HOOK_AGENT=pm\n",
        "s.sh": reasonVariant("dynamic-value"),
      });
      const allUnmapped = await run(allUnmappedTree, ["migrate", "legacy", "--json"]);
      expect(allUnmapped.exitCode).toBe(1);
      expect(allUnmapped.data).toBeUndefined();
      const allUnmappedSummary = String(allUnmapped.error?.summary);
      expect(allUnmappedSummary).toContain(join(allUnmappedTree.profilesDir, "u.sh"));
      expect(allUnmappedSummary).toContain("ADOS_HOOK_AGENT");
      expect(allUnmappedSummary).toContain(join(allUnmappedTree.profilesDir, "s.sh"));
      expect(allUnmappedSummary).toContain("dynamic-value at line 11");
    } finally {
      cleanTree.dispose();
      partialTree.dispose();
      refusalTree.dispose();
      allUnmappedTree.dispose();
    }
  }, 30_000);
});

describe("GH-375 TC-MIG-034 determinism across repeats, compositions and flag permutations", () => {
  test("three repeats, two write orders and three --file permutations agree byte for byte", async () => {
    const first = tree("gh375-det-a");
    const second = tree("gh375-det-b");
    try {
      materialize(first, SELECTION_FILES);
      const reversed = Object.entries(SELECTION_FILES).reverse();
      for (const [name, text] of reversed) second.write(join(second.profilesDir, name), text);
      const outputs: string[] = [];
      for (let index = 0; index < 3; index += 1) {
        const result = await run(first, ["migrate", "legacy", "--json"]);
        expect(result.exitCode).toBe(0);
        outputs.push(
          `${result.stdout.replaceAll(first.root, "<root>")}${result.stderr.replaceAll(first.root, "<root>")}`,
        );
      }
      const secondRun = await run(second, ["migrate", "legacy", "--json"]);
      outputs.push(
        `${secondRun.stdout.replaceAll(second.root, "<root>")}${secondRun.stderr.replaceAll(second.root, "<root>")}`,
      );
      expect(new Set(outputs).size).toBe(1);
      const permutations = [
        ["b.sh", "d.sh"],
        ["d.sh", "b.sh"],
        ["d.sh", "b.sh", "d.sh"],
      ] as const;
      const selected: string[] = [];
      for (const files of permutations) {
        const args = ["migrate", "legacy", "--profiles-dir", first.profilesDir];
        for (const file of files) args.push("--file", file);
        const result = await run(first, [...args, "--json"]);
        expect(result.exitCode).toBe(0);
        expect(result.counts.lists).toEqual([]);
        expect(result.counts.reads.filter((path) => path.endsWith("b.sh"))).toHaveLength(1);
        selected.push(result.stdout);
      }
      expect(new Set(selected).size).toBe(1);
    } finally {
      first.dispose();
      second.dispose();
    }
  }, 30_000);
});

describe("GH-375 TC-MIG-039 the skip-reason precedence is fixed", () => {
  test("size, readability, byte length, line count, then the grammar decides", async () => {
    const runProbe = async (
      label: string,
      probe: string,
      options: Parameters<typeof run>[2] = {},
    ): Promise<SourceRow | undefined> => {
      const scratch = tree(`gh375-precedence-${label}`);
      try {
        scratch.write(join(scratch.profilesDir, "static.sh"), "ADOS_ZAI_PEAK_START_UTC=21600\n");
        scratch.write(join(scratch.profilesDir, "probe.sh"), probe);
        const result = await run(scratch, ["migrate", "legacy", "--json"], options);
        return sourcesOf(result).find((row) => row.path.endsWith("probe.sh"));
      } finally {
        scratch.dispose();
      }
    };
    const a1Tree = tree("gh375-precedence-a1-exact");
    try {
      a1Tree.write(join(a1Tree.profilesDir, "static.sh"), "ADOS_ZAI_PEAK_START_UTC=21600\n");
      const probePath = join(a1Tree.profilesDir, "probe.sh");
      a1Tree.write(probePath, reasonVariant("dynamic-value"));
      const result = await run(a1Tree, ["migrate", "legacy", "--json"], {
        sizes: { [probePath]: 262145 },
        failRead: probePath,
      });
      const row = sourcesOf(result).find((entry) => entry.path === probePath);
      expect(row?.reason).toBe("oversized-source");
      expect(row?.line).toBeUndefined();
      expect(result.counts.reads).not.toContain(probePath);
    } finally {
      a1Tree.dispose();
    }

    const a2Tree = tree("gh375-precedence-a2");
    try {
      a2Tree.write(join(a2Tree.profilesDir, "static.sh"), "ADOS_ZAI_PEAK_START_UTC=21600\n");
      const probePath = join(a2Tree.profilesDir, "probe.sh");
      a2Tree.write(probePath, paddedBytes(262145, "ADOS_HOOK_AGENT=$HOME"));
      const result = await run(a2Tree, ["migrate", "legacy", "--json"], {
        sizes: { [probePath]: 10 },
      });
      const row = sourcesOf(result).find((entry) => entry.path === probePath);
      expect(row?.reason).toBe("oversized-source");
      expect(row?.line).toBeUndefined();
    } finally {
      a2Tree.dispose();
    }

    const a3 = await runProbe("a3", paddedBytes(262145, "ADOS_HOOK_AGENT=$HOME"));
    expect(a3?.reason).toBe("oversized-source");

    const a4 = await runProbe("a4", `${reasonVariant("dynamic-value")}\nsource ./later.sh`);
    expect(a4?.reason).toBe("dynamic-value");
    expect(a4?.line).toBe(11);

    const shellFirst = (() => {
      const lines = Array.from({ length: 2 }, (_, index) => `# filler ${index + 1}`);
      lines.push("source ./shared.sh");
      while (lines.length < 12) lines.push(`# filler ${lines.length + 1}`);
      lines.push("ADOS_HOOK_AGENT=$HOME");
      return `${lines.join("\n")}\n`;
    })();
    const a5 = await runProbe("a5", shellFirst);
    expect(a5?.reason).toBe("shell-construct");
    expect(a5?.line).toBe(3);

    const scratch = tree("gh375-precedence-a6");
    try {
      scratch.write(join(scratch.profilesDir, "static.sh"), "ADOS_ZAI_PEAK_START_UTC=21600\n");
      const result = await run(scratch, [
        "migrate",
        "legacy",
        "--profiles-dir",
        scratch.profilesDir,
        "--file",
        "static.sh",
        "--file",
        "absent.sh",
        "--json",
      ]);
      const row = sourcesOf(result).find((entry) => entry.path.endsWith("absent.sh"));
      expect(row?.reason).toBe("no-source");
      expect(row?.line).toBeUndefined();
    } finally {
      scratch.dispose();
    }
  }, 30_000);
});

describe("GH-375 TC-MIG-040 selection failure and the empty set stay whole-run", () => {
  test("an unlistable directory is unreadable-source; empty sets are no-source", async () => {
    const unlistable = tree("gh375-selection-fail");
    const empty = tree("gh375-empty");
    const noScripts = tree("gh375-no-scripts");
    try {
      mkdirSync(unlistable.profilesDir, { recursive: true });
      const result = await run(unlistable, ["migrate", "legacy", "--json"], {
        failList: unlistable.profilesDir,
      });
      expect(result.exitCode).toBe(1);
      expect(String(result.error?.summary)).toContain("unreadable-source");
      expect(String(result.error?.summary)).toContain(unlistable.profilesDir);
      expect(String(result.error?.summary)).not.toContain("no-mappable-source");

      const emptyRun = await run(empty, ["migrate", "legacy", "--json"]);
      expect(String(emptyRun.error?.summary)).toContain("no-source");
      expect(String(emptyRun.error?.summary)).not.toContain("no-mappable-source");

      mkdirSync(noScripts.profilesDir, { recursive: true });
      noScripts.write(join(noScripts.profilesDir, "notes.txt"), "not a profile\n");
      const noScriptsRun = await run(noScripts, ["migrate", "legacy", "--json"]);
      expect(String(noScriptsRun.error?.summary)).toContain("no-source");
      expect(String(noScriptsRun.error?.summary)).not.toContain("no-mappable-source");
    } finally {
      unlistable.dispose();
      empty.dispose();
      noScripts.dispose();
    }
  }, 30_000);
});

describe("GH-375 TC-MIG-041 the reference-host evidence reproduces nine skips", () => {
  test("eight dynamic profiles and the measured hook refuse with nine named skips", async () => {
    const scratch = tree("gh375-reference-host");
    try {
      materialize(scratch, referenceProfiles());
      scratch.write(scratch.hookPath, referenceHook());
      const result = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(result.exitCode).toBe(1);
      const summary = String(result.error?.summary);
      expect(summary).toContain("no-mappable-source");
      expect(summary).toContain("9 selected sources");
      REFERENCE_HOST_LINES.forEach((line, index) => {
        expect(summary).toContain(join(scratch.profilesDir, `profile-${index + 1}.sh`));
        expect(summary).toContain(`dynamic-value at line ${line}`);
      });
      expect(summary).toContain(scratch.hookPath);
      expect(summary).toContain("shell-construct at line 133");
      expect(result.data).toBeUndefined();
      for (const path of result.counts.reads) expect(path.startsWith(scratch.root)).toBe(true);
      expect(existsSync(join(scratch.repo, CONFIG_DIR))).toBe(false);
    } finally {
      scratch.dispose();
    }
  }, 30_000);
});

describe("GH-375 TC-MIG-042 a non-mappable flag literal is a disclosure", () => {
  test("the source stays admitted, the name is unmapped, no literal reaches a surface", async () => {
    const scratch = tree("gh375-disclosure");
    try {
      scratch.write(join(scratch.profilesDir, "a.sh"), flagBesideMapping());
      const result = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(result.exitCode).toBe(0);
      expect(result.error).toBeUndefined();
      const rows = sourcesOf(result);
      expect(rows.find((row) => row.path.endsWith("a.sh"))?.state).toBe("read");
      expect(exitRows(result)).toHaveLength(0);
      const report = reportOf(result) as { unmapped: string[] };
      expect(report.unmapped).toContain("ADOS_ZAI_QUOTA_DISABLED");
      const proposal = proposalOf(result);
      expect(proposal).toContain("startSecondsOfDay: 21600");
      expect(proposal).not.toContain("enabled:");
      for (const surface of [result.stdout, result.stderr, JSON.stringify(report), proposal]) {
        expect(surface).not.toContain(DISCLOSURE_MARKER);
        expect(surface).not.toContain("yes");
      }

      const flagOnlyTree = tree("gh375-disclosure-only");
      try {
        flagOnlyTree.write(join(flagOnlyTree.profilesDir, "a.sh"), flagOnly());
        const only = await run(flagOnlyTree, ["migrate", "legacy", "--json"]);
        const summary = String(only.error?.summary);
        expect(summary).toContain("no-mappable-source");
        expect(summary).toContain(join(flagOnlyTree.profilesDir, "a.sh"));
        expect(summary).toContain("ADOS_ZAI_QUOTA_DISABLED");
        expect(summary).not.toContain("yes");
      } finally {
        flagOnlyTree.dispose();
      }
    } finally {
      scratch.dispose();
    }
  }, 30_000);

  test("a grammar-admitted Object.prototype name is disclosed unmapped, never fallback.internal", async () => {
    const scratch = tree("gh375-prototype");
    const only = tree("gh375-prototype-only");
    try {
      scratch.write(
        join(scratch.profilesDir, "proto.sh"),
        `${[
          "ADOS_ZAI_PEAK_START_UTC=21600",
          "toString=x",
          "hasOwnProperty=x",
          "valueOf=x",
          "isPrototypeOf=x",
          "__proto__=x",
          "constructor=x",
          "prototype=x",
        ].join("\n")}\n`,
      );
      const result = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(result.exitCode).toBe(0);
      expect(result.error).toBeUndefined();
      const report = reportOf(result) as { unmapped: string[] };
      for (const name of [
        "toString",
        "hasOwnProperty",
        "valueOf",
        "isPrototypeOf",
        "__proto__",
        "constructor",
        "prototype",
      ]) {
        expect(report.unmapped).toContain(name);
      }
      expect(proposalOf(result)).not.toContain("toString:");
      expect(result.stderr).not.toContain("fallback.internal");

      only.write(join(only.profilesDir, "only.sh"), "toString=x\n");
      const onlyRun = await run(only, ["migrate", "legacy", "--json"]);
      expect(onlyRun.exitCode).toBe(1);
      expect(onlyRun.error?.code).toBe("provider.migrate.refused");
      expect(onlyRun.error?.code).not.toBe("fallback.internal");
      const summary = String(onlyRun.error?.summary);
      expect(summary).toContain("no-mappable-source");
      expect(summary).toContain("toString");
    } finally {
      scratch.dispose();
      only.dispose();
    }
  }, 30_000);

  test("a derived prototype-key profile segment is declined, never fallback.internal", async () => {
    const scratch = tree("gh375-derived-profile");
    const only = tree("gh375-derived-profile-only");
    const before = prototypeOwnNames();
    try {
      // The profile literal becomes a path segment in the per-agent model
      // derivation; a prototype key must decline that derivation while the
      // source stays admitted (DM-8, AC-F1-3).
      scratch.write(join(scratch.profilesDir, "derived.sh"), derivedProfilePrototype());
      const result = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(result.exitCode).toBe(0);
      expect(result.error).toBeUndefined();
      expect(unmappedOf(result)).toContain("OC_ADOS_AGENT_X_MODEL");
      expect(mappedOf(result).some((entry) => entry.name === "ADOS_ZAI_PEAK_START_UTC")).toBe(true);
      expect(result.stderr).not.toContain("fallback.internal");
      for (const entry of mappedOf(result)) {
        expect(entry.target).not.toContain("__proto__");
      }

      // Without the mapped companion the profile literal still maps as a value
      // (it is a value, not a path segment), so the run stays a typed clean
      // verdict; only the derived agent-model name is declined.
      only.write(join(only.profilesDir, "only.sh"), derivedProfilePrototypeOnly());
      const onlyRun = await run(only, ["migrate", "legacy", "--json"]);
      expect(onlyRun.exitCode).toBe(0);
      expect(onlyRun.error).toBeUndefined();
      expect(unmappedOf(onlyRun)).toContain("OC_ADOS_AGENT_X_MODEL");
      expect(mappedOf(onlyRun).map((entry) => entry.name)).toEqual(["OC_ADOS_MODEL_PROFILE"]);
      expect(onlyRun.stderr).not.toContain("fallback.internal");
    } finally {
      expect(prototypeOwnNames()).toEqual(before);
      expect(({} as { seats?: unknown }).seats).toBeUndefined();
      expect(({} as { model?: unknown }).model).toBeUndefined();
      scratch.dispose();
      only.dispose();
    }
  }, 30_000);

  test("a derived prototype-key agent token is declined once a profile is declared", async () => {
    const scratch = tree("gh375-derived-agent");
    const only = tree("gh375-derived-agent-only");
    const before = prototypeOwnNames();
    try {
      // F-31: the derivation returns before the guard unless a profile is
      // declared, so the fixture carries one; the lowercased agent token is
      // then the data-derived segment that must decline, while the profile
      // itself maps as a value (DM-8, AC-F1-3).
      scratch.write(join(scratch.profilesDir, "derived.sh"), derivedAgentPrototype());
      const result = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(result.exitCode).toBe(0);
      expect(result.error).toBeUndefined();
      expect(unmappedOf(result)).toContain("OC_ADOS_AGENT___proto___MODEL");
      expect(mappedOf(result).some((entry) => entry.name === "OC_ADOS_MODEL_PROFILE")).toBe(true);
      expect(mappedOf(result).some((entry) => entry.name === "ADOS_ZAI_PEAK_START_UTC")).toBe(true);
      expect(proposalOf(result)).toContain("startSecondsOfDay: 21600");
      expect(proposalOf(result)).toContain('base: "zai"');
      for (const entry of mappedOf(result)) expect(entry.target).not.toContain("__proto__");
      // The derived name is declined, so no `__proto__` key reaches the branch.
      expect(proposalOf(result)).not.toContain("__proto__:");
      expect(result.stderr).not.toContain("fallback.internal");

      // A declared profile always maps, so this position has no all-unmapped
      // variant: without the mapped companion the run is still a typed exit 0
      // with the profile mapped and only the derived agent-model name declined.
      only.write(join(only.profilesDir, "only.sh"), derivedAgentPrototypeOnly());
      const onlyRun = await run(only, ["migrate", "legacy", "--json"]);
      expect(onlyRun.exitCode).toBe(0);
      expect(onlyRun.error).toBeUndefined();
      expect(unmappedOf(onlyRun)).toContain("OC_ADOS_AGENT___proto___MODEL");
      expect(mappedOf(onlyRun).map((entry) => entry.name)).toEqual(["OC_ADOS_MODEL_PROFILE"]);
      expect(proposalOf(onlyRun)).toContain('base: "zai"');
      expect(onlyRun.stderr).not.toContain("fallback.internal");
    } finally {
      expect(prototypeOwnNames()).toEqual(before);
      expect(({} as { seats?: unknown }).seats).toBeUndefined();
      expect(({} as { model?: unknown }).model).toBeUndefined();
      scratch.dispose();
      only.dispose();
    }
  }, 30_000);

  test("constructor and prototype are declined in both derived positions", async () => {
    const before = prototypeOwnNames();
    const cells = [
      {
        label: "profile-constructor",
        text: derivedProfileConstructor(),
        agentName: "OC_ADOS_AGENT_X_MODEL",
        key: "constructor",
      },
      {
        label: "profile-prototype",
        text: derivedProfilePrototypeName(),
        agentName: "OC_ADOS_AGENT_X_MODEL",
        key: "prototype",
      },
      {
        label: "agent-constructor",
        text: derivedAgentConstructor(),
        agentName: "OC_ADOS_AGENT_constructor_MODEL",
        key: "constructor",
      },
      {
        label: "agent-prototype",
        text: derivedAgentPrototypeName(),
        agentName: "OC_ADOS_AGENT_prototype_MODEL",
        key: "prototype",
      },
    ] as const;
    try {
      for (const cell of cells) {
        const scratch = tree(`gh375-derived-${cell.label}`);
        try {
          scratch.write(join(scratch.profilesDir, "derived.sh"), cell.text);
          const result = await run(scratch, ["migrate", "legacy", "--json"]);
          expect(result.exitCode).toBe(0);
          expect(result.error).toBeUndefined();
          expect(unmappedOf(result)).toContain(cell.agentName);
          expect(mappedOf(result).some((entry) => entry.name === "OC_ADOS_MODEL_PROFILE")).toBe(
            true,
          );
          expect(mappedOf(result).map((entry) => entry.name)).not.toContain(cell.agentName);
          for (const entry of mappedOf(result)) {
            expect(entry.target.split(".")).not.toContain(cell.key);
          }
          // The declined segment never becomes a key; a matching prototype-literal
          // value stays quoted and is not a branch node.
          expect(proposalOf(result)).not.toContain(`${cell.key}:`);
          expect(result.stderr).not.toContain("fallback.internal");
        } finally {
          scratch.dispose();
        }
      }
    } finally {
      expect(prototypeOwnNames()).toEqual(before);
      expect(({} as { seats?: unknown }).seats).toBeUndefined();
      expect(({} as { model?: unknown }).model).toBeUndefined();
    }
  }, 30_000);

  test("the path builder writes own nodes and never reaches Object.prototype", () => {
    const before = prototypeOwnNames();
    const table: ProviderMigrateTable = {
      strings: {
        HOSTILE_PROTO: ["__proto__", "polluted"],
        HOSTILE_INHERITED: ["toString", "deep", "__proto__"],
      },
      integers: {
        HOSTILE_DEEP: ["constructor", "prototype", "polluted"],
      },
      flags: {
        HOSTILE_FLAG: {
          path: ["hasOwnProperty", "__proto__", "polluted"],
          values: { on: true },
        },
      },
      unmapped: [],
    };
    const assignments: readonly ProviderMigrateAssignment[] = [
      {
        name: "HOSTILE_PROTO",
        line: 1,
        source: "/hostile.sh",
        value: "v1",
        credentialShaped: false,
      },
      {
        name: "HOSTILE_INHERITED",
        line: 2,
        source: "/hostile.sh",
        value: "v2",
        credentialShaped: false,
      },
      {
        name: "HOSTILE_DEEP",
        line: 3,
        source: "/hostile.sh",
        value: "v3",
        credentialShaped: false,
      },
      {
        name: "HOSTILE_FLAG",
        line: 4,
        source: "/hostile.sh",
        value: "on",
        credentialShaped: false,
      },
    ];
    const proposal = buildProviderMigrationProposal({ sources: [], assignments, table });
    const branch = proposal.branch as Record<string, unknown>;

    // F-33: a parsed segment is written as an own data property; the branch
    // prototype is intact and the shared prototype gains no name.
    expect(Object.getPrototypeOf(branch)).toBe(Object.prototype);
    expect(Object.hasOwn(branch, "__proto__")).toBe(true);
    const protoNode = ownValue(branch, "__proto__") as Record<string, unknown>;
    expect(Object.hasOwn(protoNode, "polluted")).toBe(true);
    expect(ownValue(protoNode, "polluted")).toBe("v1");

    // An inherited member is never traversed: the segment creates an own node.
    expect(Object.hasOwn(branch, "toString")).toBe(true);
    const inheritedNode = ownValue(branch, "toString") as Record<string, unknown>;
    expect(Object.hasOwn(inheritedNode, "deep")).toBe(true);
    const deepNode = ownValue(inheritedNode, "deep") as Record<string, unknown>;
    expect(Object.hasOwn(deepNode, "__proto__")).toBe(true);
    expect(ownValue(deepNode, "__proto__")).toBe("v2");

    expect(Object.hasOwn(branch, "constructor")).toBe(true);
    const constructorNode = ownValue(branch, "constructor") as Record<string, unknown>;
    expect(Object.hasOwn(constructorNode, "prototype")).toBe(true);
    const prototypeNode = ownValue(constructorNode, "prototype") as Record<string, unknown>;
    expect(ownValue(prototypeNode, "polluted")).toBe("v3");

    expect(Object.hasOwn(branch, "hasOwnProperty")).toBe(true);
    const hasOwnNode = ownValue(branch, "hasOwnProperty") as Record<string, unknown>;
    const hasOwnProto = ownValue(hasOwnNode, "__proto__") as Record<string, unknown>;
    expect(ownValue(hasOwnProto, "polluted")).toBe(true);

    expect(proposal.yaml).toContain("__proto__:");
    expect(({} as { polluted?: unknown }).polluted).toBeUndefined();
    expect(prototypeOwnNames()).toEqual(before);
  }, 30_000);

  test("the accepted literals keep their delivered mapping", async () => {
    const scratch = tree("gh375-disclosure-accepted");
    try {
      materialize(scratch, {
        "a.sh": acceptedOne(),
        "b.sh": acceptedZero(),
        "c.sh": flagAbsent(),
      });
      const result = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(result.exitCode).toBe(0);
      expect(proposalOf(result)).toContain("enabled: false");
      expect(
        mappedOf(result).filter((entry) => entry.name === "ADOS_ZAI_QUOTA_DISABLED"),
      ).toHaveLength(1);
      const absentSource = sourcesOf(result).find((row) => row.path.endsWith("c.sh"));
      expect(absentSource?.state).toBe("read");
    } finally {
      scratch.dispose();
    }
  }, 30_000);
});

describe("GH-375 TC-MIG-043 a name declared twice is carried once, from the first source", () => {
  test("the first source wins, the later source keeps its other names, and flag order is not an input", async () => {
    const scratch = tree("gh375-duplicate");
    const reversed = tree("gh375-duplicate-reversed");
    try {
      materialize(scratch, duplicateFiles());
      const result = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(result.exitCode).toBe(0);
      const duplicates = mappedOf(result).filter((entry) => entry.name === DUPLICATE_NAME);
      expect(duplicates).toHaveLength(1);
      expect(proposalOf(result)).toContain(`bufferSeconds: ${FIRST_LITERAL}`);
      expect(proposalOf(result)).not.toContain(`bufferSeconds: ${LATER_LITERAL}`);
      expect(mappedOf(result).some((entry) => entry.name === "ADOS_ZAI_MAX_SLEEP_LOOPS")).toBe(
        true,
      );
      expect(sourcesOf(result).find((row) => row.path.endsWith("b.sh"))?.state).toBe("read");

      scratch.write(scratch.hookPath, duplicateHook());
      const withHook = await run(scratch, ["migrate", "legacy", "--json"]);
      expect(mappedOf(withHook).filter((entry) => entry.name === DUPLICATE_NAME)).toHaveLength(1);
      expect(proposalOf(withHook)).toContain(`bufferSeconds: ${FIRST_LITERAL}`);

      const entries = Object.entries(duplicateFiles()).reverse();
      for (const [name, text] of entries) reversed.write(join(reversed.profilesDir, name), text);
      const reversedRun = await run(reversed, ["migrate", "legacy", "--json"]);
      expect(mappedOf(reversedRun).filter((entry) => entry.name === DUPLICATE_NAME)).toHaveLength(
        1,
      );
      expect(proposalOf(reversedRun)).toContain(`bufferSeconds: ${FIRST_LITERAL}`);
    } finally {
      scratch.dispose();
      reversed.dispose();
    }
  }, 30_000);
});
