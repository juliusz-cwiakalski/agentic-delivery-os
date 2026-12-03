/**
 * GH-418 F-7, AC-10, AC-11, AC-22, N8 — the reference-host harness-resolution
 * fixture runner.
 *
 * Usage: `bun run scripts/checks/agent-resolution/fixture.ts [--golden <path>]
 * [--project <dir>] [--scratch <dir>] [--allow-skip] [--mutate <agent>
 * <action> [resource] [effect]]`.
 *
 * The scratch root is a FIXED POSIX default (`/tmp`), never `os.tmpdir()`
 * unchecked: a delivery lane sets `TMPDIR` inside its checkout, and a project
 * there has the checkout's `.opencode` as an ancestor. Any root inside the
 * repository, or under an ancestor `.opencode`, is refused with exit 3 naming
 * the offending ancestor before anything is written and before the harness is
 * invoked.
 *
 * The synthetic `control.md` is always written into the selected project. The
 * harness is invoked as `opencode --standalone debug agents` with scratch
 * `HOME`, the four `XDG_*` roots and `OPENCODE_DB`, and the run performs a
 * post-run process check that excludes the runner's own process tree.
 *
 * Exit contract: 0 green; 1 mismatch; 2 only when the harness binary is
 * missing (the only skippable arm; `--allow-skip` prints a skip reason and
 * exits 0); 3 for an invocation, isolation, parse, process or timeout failure,
 * never skippable and never reported as a mismatch. A roster element or a rule
 * element that cannot be read is a parse failure: it is never dropped silently,
 * because a dropped element would turn a harness schema drift into a green run.
 */
import { spawnSync } from "node:child_process";
import {
  accessSync,
  constants,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, delimiter, dirname, join, resolve, sep } from "node:path";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import {
  CONTROL_ID,
  compareResolution,
  type Golden,
  type GoldenAgent,
  type ResolvedAgent,
  type Rule,
  resolvedBuiltins,
  ruleKey,
} from "./compare";

export const DEFAULT_SCRATCH_ROOT = "/tmp";
export const DEFAULT_GOLDEN = "tests/fixtures/agent-permissions/roster.json";
export const ARTIFACT_DIRECTORY = "tmp/tmpdir/agent-resolution";
export const ARTIFACT_JSON = `${ARTIFACT_DIRECTORY}/reference-host-resolution.json`;
export const ARTIFACT_MARKDOWN = `${ARTIFACT_DIRECTORY}/reference-host-resolution.md`;
export const INVOCATION = "opencode --standalone debug agents";
export const SCHEMA_VERSION = "agent-resolution.v1";

const EXIT_GREEN = 0;
const EXIT_MISMATCH = 1;
const EXIT_MISSING = 2;
const EXIT_INFRASTRUCTURE = 3;

/** An explicit child-output ceiling: Bun's 1 MiB default is below the roster. */
const MAX_BUFFER = 64 * 1024 * 1024;

/** The only ambient variables the harness child inherits. */
const ENVIRONMENT_PASSTHROUGH = [
  "PATH",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "TZ",
  "TERM",
  "SHELL",
  "COLORTERM",
  "NO_COLOR",
] as const;

type MutateTarget = {
  readonly agent: string;
  readonly action: string;
  readonly resource?: string;
  readonly effect?: string;
};

type Options = {
  readonly golden: string;
  readonly fixtureDir?: string;
  readonly scratch: string;
  readonly allowSkip: boolean;
  readonly mutate?: MutateTarget;
};

/** A classified runner exit: unwinds through the session cleanup, then exits. */
export class FixtureExit extends Error {
  readonly code: number;

  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

const fail = (code: number, message: string): never => {
  process.stdout.write(`${message}\n`);
  throw new FixtureExit(code, message);
};

export const parseArgs = (argv: readonly string[]): Options => {
  let golden = DEFAULT_GOLDEN;
  let fixtureDir: string | undefined;
  let scratch = DEFAULT_SCRATCH_ROOT;
  let allowSkip = false;
  let mutate: MutateTarget | undefined;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--golden") {
      golden =
        argv[index + 1] ?? fail(EXIT_INFRASTRUCTURE, "agent-resolution: --golden needs a path");
      index += 1;
    } else if (arg === "--project") {
      fixtureDir =
        argv[index + 1] ??
        fail(EXIT_INFRASTRUCTURE, "agent-resolution: --project needs a directory");
      index += 1;
    } else if (arg === "--scratch") {
      scratch =
        argv[index + 1] ??
        fail(EXIT_INFRASTRUCTURE, "agent-resolution: --scratch needs a directory");
      index += 1;
    } else if (arg === "--allow-skip") {
      allowSkip = true;
    } else if (arg === "--mutate") {
      const values: string[] = [];
      for (let next = index + 1; next < argv.length && values.length < 4; next += 1) {
        const value = argv[next];
        if (value === undefined || value.startsWith("--")) break;
        values.push(value);
      }
      const [agent, action, resource, effect] = values;
      if (agent === undefined || action === undefined) {
        fail(
          EXIT_INFRASTRUCTURE,
          "agent-resolution: --mutate needs <agent> <action> [resource] [effect]",
        );
      }
      mutate = {
        agent,
        action,
        ...(resource === undefined ? {} : { resource }),
        ...(effect === undefined ? {} : { effect }),
      };
      index += values.length;
    } else {
      fail(EXIT_INFRASTRUCTURE, `agent-resolution: unrecognised argument ${arg}`);
    }
  }
  return {
    golden,
    ...(fixtureDir === undefined ? {} : { fixtureDir }),
    scratch,
    allowSkip,
    ...(mutate === undefined ? {} : { mutate }),
  };
};

/**
 * The symlink-resolved form of a path, resolving the nearest existing ancestor
 * when the path itself does not exist yet, so a symlinked root cannot slip past
 * the isolation checks.
 */
const canonical = (path: string): string => {
  const suffix: string[] = [];
  let current = resolve(path);
  for (;;) {
    try {
      return join(realpathSync(current), ...suffix.reverse());
    } catch {
      const parent = dirname(current);
      if (parent === current) return resolve(path);
      suffix.push(basename(current));
      current = parent;
    }
  }
};

/** Whether `path` is `ancestor` or below it. */
const within = (ancestor: string, path: string): boolean =>
  path === ancestor || path.startsWith(`${ancestor}${sep}`);

/** The nearest ancestor (or self) directory named `.opencode`. */
const opencodeAncestor = (path: string): string | undefined => {
  let current = path;
  for (;;) {
    if (basename(current) === ".opencode") return current;
    const parent = dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
};

/**
 * Refuse any scratch or project root inside the repository or under an
 * ancestor `.opencode`, naming the offending ancestor.
 */
const assertIsolated = (label: string, path: string, repositoryRoot: string): void => {
  const absolute = canonical(path);
  const repository = canonical(repositoryRoot);
  if (within(repository, absolute)) {
    fail(
      EXIT_INFRASTRUCTURE,
      `agent-resolution: refused ${label} ${absolute}: it is inside the repository ${repository}, whose .opencode is an ancestor of every path under it; pass --${label} outside the checkout`,
    );
  }
  const ancestor = opencodeAncestor(absolute);
  if (ancestor !== undefined) {
    fail(
      EXIT_INFRASTRUCTURE,
      `agent-resolution: refused ${label} ${absolute}: the ancestor ${ancestor} holds a .opencode of its own, so the run would load ambient definitions`,
    );
  }
};

const findExecutable = (name: string): string | undefined => {
  for (const directory of (process.env.PATH ?? "").split(delimiter)) {
    if (directory.length === 0) continue;
    const candidate = join(directory, name);
    try {
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch {
      // not here
    }
  }
  return undefined;
};

const splitFrontmatter = (
  text: string,
): { readonly frontmatter: string; readonly body: string } => {
  const lines = text.split("\n");
  if (lines.indexOf("---") !== 0) return { frontmatter: "", body: text };
  for (let index = 1; index < lines.length; index += 1) {
    if (lines[index] === "---") {
      return {
        frontmatter: lines.slice(1, index).join("\n"),
        body: lines.slice(index + 1).join("\n"),
      };
    }
  }
  return { frontmatter: "", body: text };
};

const copyDefinitions = (repositoryRoot: string, fixtureRoot: string): void => {
  const source = join(repositoryRoot, ".opencode/agents");
  const target = join(fixtureRoot, ".opencode/agents");
  mkdirSync(target, { recursive: true });
  for (const entry of readdirSync(source)) {
    if (!entry.endsWith(".md")) continue;
    writeFileSync(join(target, entry), readFileSync(join(source, entry)));
  }
};

const writeControl = (fixtureRoot: string): void => {
  const target = join(fixtureRoot, ".opencode/agents");
  mkdirSync(target, { recursive: true });
  writeFileSync(
    join(target, `${CONTROL_ID}.md`),
    "---\ndescription: control\nmode: all\n---\n\ncontrol\n",
  );
};

/** The definition bodies of a project, keyed by agent id, for the system comparison. */
const fixtureBodies = (fixtureRoot: string): Record<string, string> => {
  const directory = join(fixtureRoot, ".opencode/agents");
  const bodies: Record<string, string> = {};
  for (const entry of readdirSync(directory)) {
    if (!entry.endsWith(".md")) continue;
    const body = splitFrontmatter(readFileSync(join(directory, entry), "utf8")).body;
    bodies[entry.slice(0, -3)] = body;
  }
  return bodies;
};

const parentOf = (pid: number): number | undefined => {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
    const close = stat.lastIndexOf(")");
    const fields = stat.slice(close + 2).split(" ");
    const ppid = Number(fields[1]);
    return Number.isFinite(ppid) ? ppid : undefined;
  } catch {
    return undefined;
  }
};

/** The runner's own process and its ancestors: excluded from the survival check. */
const ownProcessTree = (): Set<number> => {
  const pids = new Set<number>([process.pid]);
  let pid = process.pid;
  for (let depth = 0; depth < 64; depth += 1) {
    const parent = parentOf(pid);
    if (parent === undefined || parent <= 1 || pids.has(parent)) break;
    pids.add(parent);
    pid = parent;
  }
  return pids;
};

const processSurvivors = (roots: readonly string[]): string[] => {
  const own = ownProcessTree();
  const survivors: string[] = [];
  let entries: string[];
  try {
    entries = readdirSync("/proc");
  } catch {
    return survivors;
  }
  for (const entry of entries) {
    if (!/^\d+$/u.test(entry)) continue;
    const pid = Number(entry);
    if (own.has(pid)) continue;
    let command = "";
    let cwd = "";
    try {
      command = readFileSync(`/proc/${entry}/cmdline`, "utf8").split("\0").join(" ");
    } catch {
      continue;
    }
    try {
      cwd = readlinkSync(`/proc/${entry}/cwd`);
    } catch {
      cwd = "";
    }
    for (const root of roots) {
      if (command.includes(root) || cwd === root || cwd.startsWith(`${root}${sep}`)) {
        survivors.push(`pid ${entry} (${cwd || "?"}): ${command.trim().slice(0, 160)}`);
        break;
      }
    }
  }
  return survivors;
};

const wait = (milliseconds: number): void => {
  const until = Date.now() + milliseconds;
  while (Date.now() < until) {
    // bounded busy wait; no timers in a synchronous runner
  }
};

/**
 * The rule list of `value`, keyed by `context`. An element that is not a rule
 * would be dropped from the comparison, so it is an infrastructure failure
 * naming the context and the offending index instead.
 */
const asRules = (value: unknown, context: string): Rule[] => {
  if (!Array.isArray(value)) {
    fail(
      EXIT_INFRASTRUCTURE,
      `agent-resolution: ${context} carries no rule list, so the run cannot read it as the harness printed it`,
    );
  }
  const rules: Rule[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const entry: unknown = value[index];
    if (entry === null || typeof entry !== "object") {
      fail(
        EXIT_INFRASTRUCTURE,
        `agent-resolution: ${context} carries a non-object rule at index ${index}`,
      );
    }
    const record = entry as Record<string, unknown>;
    if (
      typeof record.action !== "string" ||
      typeof record.resource !== "string" ||
      typeof record.effect !== "string"
    ) {
      fail(
        EXIT_INFRASTRUCTURE,
        `agent-resolution: ${context} carries a malformed rule at index ${index}: action, resource and effect must each be a string`,
      );
    }
    rules.push({ action: record.action, resource: record.resource, effect: record.effect });
  }
  return rules;
};

/**
 * The resolved roster. Without a validation boundary a malformed element would
 * vanish from the comparison while the run reported green, so every element is
 * checked and a failure names the roster index or the agent it belongs to.
 */
const asRoster = (value: unknown): ResolvedAgent[] => {
  if (!Array.isArray(value)) {
    fail(EXIT_INFRASTRUCTURE, "agent-resolution: the harness output is not a JSON array");
  }
  const agents: ResolvedAgent[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const entry: unknown = value[index];
    if (entry === null || typeof entry !== "object") {
      fail(
        EXIT_INFRASTRUCTURE,
        `agent-resolution: the harness roster element ${index} is not an object`,
      );
    }
    const record = entry as Record<string, unknown>;
    if (typeof record.id !== "string") {
      fail(
        EXIT_INFRASTRUCTURE,
        `agent-resolution: the harness roster element ${index} carries no string id`,
      );
    }
    agents.push({
      id: record.id,
      ...(typeof record.mode === "string" ? { mode: record.mode } : {}),
      ...(typeof record.hidden === "boolean" ? { hidden: record.hidden } : {}),
      ...(typeof record.steps === "number" ? { steps: record.steps } : {}),
      ...(typeof record.system === "string" ? { system: record.system } : {}),
      permissions: asRules(record.permissions, `the roster agent ${record.id}`),
    });
  }
  return agents;
};

/**
 * Read and validate the golden. A malformed, empty or vacuous golden is an
 * infrastructure failure, never a green run on a shrunken oracle and never a
 * mismatch.
 */
const readGolden = (path: string): Golden => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    fail(EXIT_INFRASTRUCTURE, `agent-resolution: the golden ${path} is not valid JSON`);
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    fail(EXIT_INFRASTRUCTURE, `agent-resolution: the golden ${path} is not a JSON object`);
  }
  const record = parsed as Record<string, unknown>;
  const entries = record.agents;
  if (!Array.isArray(entries) || entries.length === 0) {
    fail(
      EXIT_INFRASTRUCTURE,
      `agent-resolution: the golden ${path} declares no agents, so the oracle would be vacuous`,
    );
  }
  const agents: GoldenAgent[] = [];
  for (const entry of entries) {
    if (entry === null || typeof entry !== "object" || Array.isArray(entry)) {
      fail(EXIT_INFRASTRUCTURE, `agent-resolution: the golden ${path} has a malformed agent entry`);
    }
    const agent = entry as Record<string, unknown>;
    if (typeof agent.name !== "string" || typeof agent.mode !== "string") {
      fail(EXIT_INFRASTRUCTURE, `agent-resolution: the golden ${path} has a malformed agent entry`);
    }
    agents.push({
      name: agent.name,
      mode: agent.mode,
      declares: agent.declares === true,
      expectedRules: asRules(agent.expectedRules, `the golden agent ${agent.name}`),
      ...(typeof agent.steps === "number" ? { steps: agent.steps } : {}),
    });
  }
  const declaring = agents.filter((agent) => agent.declares && agent.expectedRules.length > 0);
  if (declaring.length === 0) {
    fail(
      EXIT_INFRASTRUCTURE,
      `agent-resolution: the golden ${path} declares no agent permissions, so the oracle would be vacuous`,
    );
  }
  return { agents };
};

const harnessVersion = (binary: string, environment: Readonly<Record<string, string>>): string => {
  const result = spawnSync(binary, ["--version"], {
    encoding: "utf8",
    timeout: 30_000,
    maxBuffer: MAX_BUFFER,
    env: environment,
  });
  const text = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  const match = /v?(\d+\.\d+\.\d+)/u.exec(text);
  return match?.[0] ?? "unknown";
};

/** The roster ids that appear more than once, in first-seen order. */
export const duplicateIds = (ids: readonly string[]): string[] => {
  const seen = new Set<string>();
  const duplicates: string[] = [];
  for (const id of ids) {
    if (seen.has(id)) {
      if (!duplicates.includes(id)) duplicates.push(id);
    } else {
      seen.add(id);
    }
  }
  return duplicates;
};

/** Remove exactly the named rule from a copied definition file. */
const mutateDefinition = (file: string, target: MutateTarget): boolean => {
  const text = readFileSync(file, "utf8");
  const { frontmatter, body } = splitFrontmatter(text);
  const parsed: unknown = parseYaml(frontmatter);
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return false;
  const record = parsed as Record<string, unknown>;
  const permissions = record.permissions;
  if (!Array.isArray(permissions)) return false;
  const index = permissions.findIndex((entry: unknown) => {
    if (entry === null || typeof entry !== "object") return false;
    const rule = entry as Record<string, unknown>;
    if (rule.action !== target.action) return false;
    if (target.resource !== undefined && rule.resource !== target.resource) return false;
    if (target.effect !== undefined && rule.effect !== target.effect) return false;
    return true;
  });
  if (index < 0) return false;
  permissions.splice(index, 1);
  writeFileSync(file, `---\n${stringifyYaml(record).trimEnd()}\n---\n${body}`);
  return true;
};

type RunOutcome = {
  readonly resolved: ResolvedAgent[];
  readonly roots: string[];
  readonly scratch: string;
};

type ScratchHomes = {
  readonly home: string;
  readonly environment: Readonly<Record<string, string>>;
};

/**
 * Create the scratch home, the four XDG roots and the database, and build the
 * child environment as an allow-list: an ambient `OPENCODE_CONFIG` or
 * `OPENCODE_CONFIG_DIR` is never inherited.
 */
const prepareScratch = (scratch: string): ScratchHomes => {
  const home = join(scratch, "home");
  const xdgConfig = join(scratch, "xdg", "config");
  const xdgData = join(scratch, "xdg", "data");
  const xdgState = join(scratch, "xdg", "state");
  const xdgCache = join(scratch, "xdg", "cache");
  for (const directory of [home, xdgConfig, xdgData, xdgState, xdgCache]) {
    mkdirSync(directory, { recursive: true });
  }
  const environment: Record<string, string> = {};
  for (const name of ENVIRONMENT_PASSTHROUGH) {
    const value = process.env[name];
    if (value !== undefined) environment[name] = value;
  }
  environment.HOME = home;
  environment.XDG_CONFIG_HOME = xdgConfig;
  environment.XDG_DATA_HOME = xdgData;
  environment.XDG_STATE_HOME = xdgState;
  environment.XDG_CACHE_HOME = xdgCache;
  environment.OPENCODE_DB = join(scratch, "opencode.db");
  return { home, environment };
};

const runHarness = (
  binary: string,
  fixtureRoot: string,
  scratch: string,
  homes: ScratchHomes,
): RunOutcome => {
  const roots = [fixtureRoot, scratch];
  const result = spawnSync(binary, ["--standalone", "debug", "agents"], {
    cwd: fixtureRoot,
    encoding: "utf8",
    timeout: 120_000,
    maxBuffer: MAX_BUFFER,
    env: homes.environment,
  });
  if (result.error !== undefined && result.error !== null) {
    const reason = result.error instanceof Error ? result.error.message : String(result.error);
    fail(EXIT_INFRASTRUCTURE, `agent-resolution: the harness invocation failed (${reason})`);
  }
  if (result.status !== 0) {
    fail(
      EXIT_INFRASTRUCTURE,
      `agent-resolution: ${INVOCATION} exited ${String(result.status)} without a usable roster: ${(result.stderr ?? "").trim().slice(0, 400)}`,
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(result.stdout ?? "");
  } catch {
    fail(EXIT_INFRASTRUCTURE, `agent-resolution: ${INVOCATION} did not print a JSON array`);
  }
  const resolved = asRoster(parsed);
  if (resolved.length === 0) {
    fail(EXIT_INFRASTRUCTURE, `agent-resolution: ${INVOCATION} printed an empty roster`);
  }
  const duplicates = duplicateIds(resolved.map((agent) => agent.id));
  if (duplicates.length > 0) {
    fail(
      EXIT_INFRASTRUCTURE,
      `agent-resolution: the harness roster repeats the id(s) ${duplicates.join(", ")}`,
    );
  }
  wait(200);
  const survivors = processSurvivors(roots);
  if (survivors.length > 0) {
    fail(
      EXIT_INFRASTRUCTURE,
      `agent-resolution: a process survived the run under a scratch root:\n  ${survivors.join("\n  ")}`,
    );
  }
  return { resolved, roots, scratch };
};

const writeArtifact = (
  repositoryRoot: string,
  golden: Golden,
  version: string,
  runDate: string,
  outcome: RunOutcome,
  controlRules: readonly Rule[],
  home: string,
): void => {
  const normalize = (rule: Rule): Rule => ({
    ...rule,
    resource: rule.resource.split(home).join("~"),
  });
  const directory = join(repositoryRoot, ARTIFACT_DIRECTORY);
  mkdirSync(directory, { recursive: true });
  const body: {
    id: string;
    mode?: string;
    hidden?: boolean;
    steps?: number;
    declared: readonly Rule[];
    prefixEqualsControl: boolean;
    tailEqualsControl: boolean;
  }[] = [];
  const prefix = controlRules.slice(0, 4);
  const tail = controlRules.slice(4);
  const resolvedById = new Map(outcome.resolved.map((agent) => [agent.id, agent]));
  for (const goldenAgent of golden.agents) {
    const agent = resolvedById.get(goldenAgent.name);
    if (agent === undefined) continue;
    const rules = (agent.permissions ?? []).map(normalize);
    const count = goldenAgent.expectedRules.length;
    const declared = rules.slice(4, 4 + count);
    const prefixEqualsControl =
      rules.slice(0, 4).map(ruleKey).join(",") === prefix.map(ruleKey).join(",");
    const tailEqualsControl =
      rules
        .slice(4 + count)
        .map(ruleKey)
        .join(",") === tail.map(ruleKey).join(",");
    body.push({
      id: agent.id,
      ...(agent.mode === undefined ? {} : { mode: agent.mode }),
      ...(agent.hidden === undefined ? {} : { hidden: agent.hidden }),
      ...(agent.steps === undefined ? {} : { steps: agent.steps }),
      declared,
      prefixEqualsControl,
      tailEqualsControl,
    });
  }
  const control = resolvedById.get(CONTROL_ID);
  const artifact = {
    schemaVersion: SCHEMA_VERSION,
    harnessVersion: version,
    runDate,
    invocation: INVOCATION,
    roots: outcome.roots,
    control: { id: CONTROL_ID, rules: (control?.permissions ?? []).map(normalize) },
    builtins: resolvedBuiltins(outcome.resolved),
    agents: body,
  };
  writeFileSync(join(repositoryRoot, ARTIFACT_JSON), `${JSON.stringify(artifact, null, 2)}\n`);
  const lines = [
    "# Reference-host harness resolution",
    "",
    `- harness version: ${version}`,
    `- run date: ${runDate}`,
    `- invocation: ${INVOCATION}`,
    `- scratch roots: ${outcome.roots.join(", ")}`,
    "",
    "## control",
    "",
    ...(control?.permissions ?? []).map((rule) => `- \`${ruleKey(rule)}\``),
    "",
    `## agents (${body.length})`,
    "",
    ...body.map(
      (agent) =>
        `- \`${agent.id}\`: ${agent.declared.length} declared rule(s), prefix ${agent.prefixEqualsControl ? "ok" : "DIFFERS"}, tail ${agent.tailEqualsControl ? "ok" : "DIFFERS"}`,
    ),
    "",
  ];
  writeFileSync(join(repositoryRoot, ARTIFACT_MARKDOWN), `${lines.join("\n")}`);
};

const main = (): number => {
  const options = parseArgs(process.argv.slice(2));
  const repositoryRoot = canonical(process.cwd());
  const scratchRoot = canonical(options.scratch);
  assertIsolated("scratch", scratchRoot, repositoryRoot);
  if (!existsSync(scratchRoot)) {
    fail(EXIT_INFRASTRUCTURE, `agent-resolution: the scratch root ${scratchRoot} does not exist`);
  }
  if (options.fixtureDir !== undefined) {
    assertIsolated("project", options.fixtureDir, repositoryRoot);
  }

  const binary = findExecutable("opencode");
  if (binary === undefined) {
    if (options.allowSkip) {
      process.stdout.write("agent-resolution: skip — the harness binary is not on the PATH\n");
      return EXIT_GREEN;
    }
    fail(EXIT_MISSING, "agent-resolution: harness binary not found");
  }

  const goldenPath = resolve(options.golden);
  if (!existsSync(goldenPath)) {
    fail(EXIT_INFRASTRUCTURE, `agent-resolution: the golden ${goldenPath} does not exist`);
  }
  const golden = readGolden(goldenPath);

  const session = mkdtempSync(join(scratchRoot, "gh418-agent-resolution-"));
  try {
    const fixtureRoot =
      options.fixtureDir === undefined ? join(session, "project") : resolve(options.fixtureDir);
    if (options.fixtureDir === undefined) copyDefinitions(repositoryRoot, fixtureRoot);
    writeControl(fixtureRoot);

    if (options.mutate !== undefined) {
      const file = join(fixtureRoot, ".opencode/agents", `${options.mutate.agent}.md`);
      if (!existsSync(file)) {
        fail(
          EXIT_INFRASTRUCTURE,
          `agent-resolution: --mutate names ${options.mutate.agent}, which is not a definition in the project`,
        );
      }
      if (!mutateDefinition(file, options.mutate)) {
        fail(
          EXIT_INFRASTRUCTURE,
          `agent-resolution: --mutate ${options.mutate.agent} ${options.mutate.action} matches no declared rule, so there is nothing to remove`,
        );
      }
    }

    const homes = prepareScratch(session);
    const version = harnessVersion(binary, homes.environment);
    const runDate = new Date().toISOString().slice(0, 10);
    const outcome = runHarness(binary, fixtureRoot, session, homes);
    const bodies = fixtureBodies(fixtureRoot);
    const findings = compareResolution({
      resolved: outcome.resolved,
      golden,
      home: homes.home,
      bodies,
    });
    const control = outcome.resolved.find((agent) => agent.id === CONTROL_ID);
    writeArtifact(
      repositoryRoot,
      golden,
      version,
      runDate,
      outcome,
      control?.permissions ?? [],
      homes.home,
    );

    if (findings.length > 0) {
      for (const finding of findings) {
        process.stdout.write(`agent-resolution: ${finding.agent}: ${finding.detail}\n`);
      }
      process.stdout.write(`agent-resolution: ${findings.length} mismatch(es)\n`);
      return EXIT_MISMATCH;
    }
    const declared = golden.agents.filter((agent) => agent.expectedRules.length > 0).length;
    process.stdout.write(
      `agent-resolution: ok — ${outcome.resolved.length} resolved agents, ${golden.agents.length} golden, ${declared} declaring, harness ${version}\n`,
    );
    return EXIT_GREEN;
  } finally {
    rmSync(session, { recursive: true, force: true });
  }
};

/** Map an unexpected error to the infrastructure exit without a stack trace. */
const run = (): number => {
  try {
    return main();
  } catch (error) {
    if (error instanceof FixtureExit) return error.code;
    const message = error instanceof Error ? error.message : String(error);
    const firstLine = message.split("\n")[0] ?? message;
    process.stdout.write(`agent-resolution: infrastructure failure (${firstLine})\n`);
    return EXIT_INFRASTRUCTURE;
  }
};

if (import.meta.main) {
  process.exit(run());
}
