#!/usr/bin/env bun
/**
 * GH-664 invocation-scoped validated workspace build helper.
 *
 * Exposes three subcommands:
 * - `open-root`: discovers the invoking root `pnpm check` process (nearest
 *   ancestor pnpm process with the `check` script) and writes one marker with
 *   a random token under the target repository scratch base.
 * - `close`: removes that owner's marker (and its invocation state).
 * - `run --package <dir> -- <build command...>`: validates the active
 *   invocation marker (owner alive and ancestor, optional env token match),
 *   computes per-package input and dist output digests, skips only on an exact
 *   match with present outputs, rebuilds on any change or missing/corrupt
 *   output, and records fingerprints only after a successful build.
 *
 * The helper keeps no persistent cross-invocation cache, starts no daemon or
 * timer, uses no network, and logs bounded repository-relative lines only.
 */
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
  chmodSync,
  type Dirent,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative as relativePath, resolve, sep } from "node:path";

const MARKER_VERSION = 1;
const STATE_VERSION = 1;
const TOKEN_ENV = "JAISHIP_BUILD_INVOCATION_TOKEN";
const PROC_ROOT_ENV = "JAISHIP_BUILD_ONCE_PROC_ROOT";
const DEFAULT_PROC_ROOT = "/proc";
const MAX_LOG_CHARS = 240;
const SCRATCH_MARKER = "tmp/tmpdir/build-once-invocations";

const procRoot = (): string => {
  const configured = process.env[PROC_ROOT_ENV];
  return configured !== undefined && configured.length > 0 ? configured : DEFAULT_PROC_ROOT;
};

type ProcessStat = {
  readonly ppid: number;
  readonly state: string;
  readonly startedMs: number;
};

type ProcessIdentity = {
  readonly pid: number;
  readonly startedMs: number;
};

type Marker = {
  readonly version: number;
  readonly token: string;
  readonly ownerPid: number;
  readonly ownerStartedMs: number;
  readonly kind: "root" | "recorder";
};

type PackageState = {
  readonly version: number;
  readonly package: string;
  readonly inputDigest: string;
  readonly outputs: Readonly<Record<string, string>>;
};

type ScratchInvocation = {
  readonly scratchBase: string;
  readonly directory: string;
  readonly marker: Marker;
};

const toPosix = (value: string): string => value.split(sep).join("/");

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const readBootSeconds = (): number | undefined => {
  try {
    const text = readFileSync(join(procRoot(), "stat"), "utf8");
    const line = text.split("\n").find((entry) => entry.startsWith("btime "));
    const seconds = Number(line?.slice("btime ".length));
    return Number.isFinite(seconds) ? seconds : undefined;
  } catch {
    return undefined;
  }
};

const readProcStat = (processId: number): ProcessStat | "missing" | "unreadable" => {
  if (!Number.isFinite(processId) || processId <= 0) return "missing";
  let text: string;
  try {
    text = readFileSync(join(procRoot(), String(processId), "stat"), "utf8");
  } catch (error) {
    const code = (error as { readonly code?: unknown }).code;
    return code === "ENOENT" ? "missing" : "unreadable";
  }
  const closing = text.lastIndexOf(")");
  if (closing < 0) return "unreadable";
  const fields = text
    .slice(closing + 2)
    .trim()
    .split(/\s+/u);
  const state = fields[0];
  const ppid = Number(fields[1]);
  const startTicks = Number(fields[19]);
  if (
    state === undefined ||
    !Number.isFinite(ppid) ||
    ppid < 0 ||
    !Number.isFinite(startTicks)
  ) {
    return "unreadable";
  }
  const bootSeconds = readBootSeconds();
  if (bootSeconds === undefined) return "unreadable";
  return { ppid, state, startedMs: bootSeconds * 1000 + startTicks * 10 };
};

const readCmdline = (processId: number): readonly string[] | undefined => {
  try {
    const raw = readFileSync(join(procRoot(), String(processId), "cmdline"), "utf8");
    const parts = raw.split("\u0000").filter((value) => value.length > 0);
    return parts.length > 0 ? parts : undefined;
  } catch {
    return undefined;
  }
};

const pnpmTokenIndex = (argv: readonly string[]): number => {
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === undefined) continue;
    const name = basename(token);
    if (name === "pnpm" || name === "pnpm.cjs" || name === "pnpm.js" || name === "pnpm.mjs") {
      return index;
    }
  }
  return -1;
};

const pnpmCheckScriptOf = (argv: readonly string[], startIndex: number): string | undefined => {
  const args = argv.slice(startIndex + 1);
  const tokens: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    if (token === undefined) continue;
    if (token === "--") break;
    if (token.startsWith("-")) {
      if (token === "-C" || token === "--dir") index += 1;
      continue;
    }
    tokens.push(token);
  }
  const first = tokens[0];
  if (first === undefined) return undefined;
  if (first === "run" || first === "run-script") return tokens[1];
  return first;
};

const isPnpmCheckProcess = (processId: number): boolean => {
  const argv = readCmdline(processId);
  if (argv === undefined) return false;
  const pnpmIndex = pnpmTokenIndex(argv);
  if (pnpmIndex < 0) return false;
  return pnpmCheckScriptOf(argv, pnpmIndex) === "check";
};

const pidWorkingDirectory = (processId: number): string | undefined => {
  try {
    return resolve(readlinkSync(join(procRoot(), String(processId), "cwd")));
  } catch {
    return undefined;
  }
};

const isPnpmCheckForRoot = (processId: number, root: string): boolean => {
  if (!isPnpmCheckProcess(processId)) return false;
  const cwd = pidWorkingDirectory(processId);
  if (cwd === undefined) return false;
  return cwd === resolve(root) || findTargetRepoRoot(cwd) === resolve(root);
};

const findPnpmCheckAncestor = (root: string): ProcessIdentity | undefined => {
  let pid = process.ppid;
  for (let depth = 0; depth < 64 && pid > 0; depth += 1) {
    const stat = readProcStat(pid);
    if (stat === "missing" || stat === "unreadable") return undefined;
    if (stat.state !== "Z" && isPnpmCheckForRoot(pid, root)) {
      return { pid, startedMs: Math.trunc(stat.startedMs) };
    }
    if (stat.ppid === pid) return undefined;
    pid = stat.ppid;
  }
  return undefined;
};

const ancestorIdentities = (): readonly ProcessIdentity[] => {
  const identities: ProcessIdentity[] = [];
  let pid = process.pid;
  for (let depth = 0; depth < 64 && pid > 0; depth += 1) {
    const stat = readProcStat(pid);
    if (stat === "missing" || stat === "unreadable") break;
    identities.push({ pid, startedMs: Math.trunc(stat.startedMs) });
    if (stat.ppid === pid) break;
    pid = stat.ppid;
  }
  return identities;
};

const readPackageJson = (path: string): Readonly<Record<string, unknown>> | undefined => {
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
};

const hasWorkspacesField = (manifest: Readonly<Record<string, unknown>>): boolean =>
  Object.hasOwn(manifest, "workspaces");

const findTargetRepoRoot = (startDirectory: string): string => {
  const directories: string[] = [];
  let current = resolve(startDirectory);
  for (let depth = 0; depth < 128; depth += 1) {
    directories.push(current);
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  for (const directory of directories) {
    if (existsSync(join(directory, "pnpm-workspace.yaml"))) return directory;
  }
  for (const directory of directories) {
    const manifest = readPackageJson(join(directory, "package.json"));
    if (manifest !== undefined && hasWorkspacesField(manifest)) return directory;
  }
  for (const directory of directories) {
    if (existsSync(join(directory, ".git"))) return directory;
  }
  return resolve(startDirectory);
};

const scratchIsIgnored = (root: string): boolean => {
  try {
    const ignore = readFileSync(join(root, ".gitignore"), "utf8");
    for (const rawLine of ignore.split("\n")) {
      const line = rawLine.trim();
      if (
        line === "tmp" ||
        line === "tmp/" ||
        line === "/tmp" ||
        line === "/tmp/" ||
        line === "tmp/**" ||
        line === "/tmp/**"
      ) {
        return true;
      }
    }
  } catch {
    // No root .gitignore; fall through to git check-ignore.
  }
  const result = spawnSync("git", ["check-ignore", "-q", SCRATCH_MARKER], {
    cwd: root,
    stdio: "ignore",
  });
  return result.status === 0;
};

const resolveGitDirectory = (root: string): string | undefined => {
  const result = spawnSync("git", ["rev-parse", "--absolute-git-dir"], {
    cwd: root,
    encoding: "utf8",
  });
  if (result.status === 0) {
    const value = String(result.stdout ?? "").trim();
    if (value.length > 0) return value;
  }
  const dotGit = join(root, ".git");
  try {
    const stats = lstatSync(dotGit);
    if (stats.isDirectory()) return dotGit;
    if (stats.isFile()) {
      const text = readFileSync(dotGit, "utf8");
      const match = /^gitdir:\s*(.+)$/mu.exec(text);
      if (match?.[1] !== undefined) return resolve(root, match[1].trim());
    }
  } catch {
    return undefined;
  }
  return undefined;
};

const resolveScratchBase = (root: string): string | undefined => {
  if (scratchIsIgnored(root)) return join(root, SCRATCH_MARKER);
  const gitDirectory = resolveGitDirectory(root);
  if (gitDirectory === undefined) return undefined;
  return join(gitDirectory, "jaiship-build-once-invocations");
};

const ensurePrivateDirectory = (path: string): void => {
  mkdirSync(path, { recursive: true, mode: 0o700 });
  try {
    chmodSync(path, 0o700);
  } catch {
    // Mode enforcement is best-effort on filesystems without POSIX modes.
  }
};

const writePrivateFile = (path: string, content: string): void => {
  writeFileSync(path, content, { encoding: "utf8", mode: 0o600 });
  try {
    chmodSync(path, 0o600);
  } catch {
    // Mode enforcement is best-effort on filesystems without POSIX modes.
  }
};

const invocationKey = (identity: ProcessIdentity): string =>
  `${identity.pid}-${Math.trunc(identity.startedMs)}`;

const invocationsRoot = (scratchBase: string): string => join(scratchBase, "invocations");

const markerPathOf = (scratchBase: string, identity: ProcessIdentity): string =>
  join(invocationsRoot(scratchBase), invocationKey(identity), "marker.json");

const stateDirectoryOf = (scratchBase: string, identity: ProcessIdentity): string =>
  join(invocationsRoot(scratchBase), invocationKey(identity), "state");

const parseMarker = (raw: unknown): Marker | undefined => {
  if (!isRecord(raw)) return undefined;
  if (raw.version !== MARKER_VERSION) return undefined;
  const token = raw.token;
  const ownerPid = raw.ownerPid;
  const ownerStartedMs = raw.ownerStartedMs;
  const kind = raw.kind;
  if (typeof token !== "string" || token.length === 0) return undefined;
  if (typeof ownerPid !== "number" || !Number.isInteger(ownerPid) || ownerPid <= 0) return undefined;
  if (typeof ownerStartedMs !== "number" || !Number.isFinite(ownerStartedMs)) return undefined;
  if (kind !== "root" && kind !== "recorder") return undefined;
  return { version: MARKER_VERSION, token, ownerPid, ownerStartedMs, kind };
};

const writeMarker = (
  scratchBase: string,
  owner: ProcessIdentity,
  token: string,
  kind: Marker["kind"],
): void => {
  const path = markerPathOf(scratchBase, owner);
  ensurePrivateDirectory(dirname(path));
  const marker: Marker = {
    version: MARKER_VERSION,
    token,
    ownerPid: owner.pid,
    ownerStartedMs: Math.trunc(owner.startedMs),
    kind,
  };
  writePrivateFile(path, `${JSON.stringify(marker)}\n`);
};

const readMarkerFile = (path: string): Marker | undefined => {
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    return parseMarker(parsed);
  } catch {
    return undefined;
  }
};

const ownerIsAlive = (marker: Marker): boolean => {
  const stat = readProcStat(marker.ownerPid);
  if (stat === "missing" || stat === "unreadable") return false;
  return stat.state !== "Z" && Math.trunc(stat.startedMs) === Math.trunc(marker.ownerStartedMs);
};

const pruneStaleInvocations = (scratchBase: string): void => {
  const root = invocationsRoot(scratchBase);
  let entries: Dirent[];
  try {
    entries = readdirSync(root, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const directory = join(root, entry.name);
    const marker = readMarkerFile(join(directory, "marker.json"));
    const malformed = marker === undefined;
    if (malformed || !ownerIsAlive(marker)) {
      rmSync(directory, { recursive: true, force: true });
    }
  }
};

const activeInvocation = (scratchBase: string): ScratchInvocation | undefined => {
  const root = invocationsRoot(scratchBase);
  let entries: Dirent[];
  try {
    entries = readdirSync(root, { withFileTypes: true });
  } catch {
    return undefined;
  }
  const ancestors = ancestorIdentities();
  const envToken = process.env[TOKEN_ENV];
  const providedToken = envToken !== undefined && envToken.length > 0 ? envToken : undefined;
  let chosen: { readonly marker: Marker; readonly distance: number; readonly directory: string } | undefined;
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const directory = join(root, entry.name);
    const marker = readMarkerFile(join(directory, "marker.json"));
    if (marker === undefined) continue;
    if (!ownerIsAlive(marker)) continue;
    const distance = ancestors.findIndex(
      (ancestor) =>
        ancestor.pid === marker.ownerPid &&
        Math.trunc(ancestor.startedMs) === Math.trunc(marker.ownerStartedMs),
    );
    if (distance < 0) continue;
    if (providedToken !== undefined) {
      if (marker.token !== providedToken) continue;
    } else if (marker.kind !== "root") {
      continue;
    }
    if (chosen === undefined || distance < chosen.distance) {
      chosen = { marker, distance, directory };
    }
  }
  if (chosen === undefined) return undefined;
  return { scratchBase, directory: chosen.directory, marker: chosen.marker };
};

const logLine = (line: string): void => {
  const bounded = line.length > MAX_LOG_CHARS ? `${line.slice(0, MAX_LOG_CHARS - 3)}...` : line;
  process.stdout.write(`${bounded}\n`);
};

const packageRelativePath = (root: string, packageDirectory: string): string => {
  const relative = toPosix(relativePath(root, packageDirectory));
  return relative.length === 0 ? "." : relative;
};

const sha256File = (path: string): string => {
  const hash = createHash("sha256");
  hash.update(readFileSync(path));
  return hash.digest("hex");
};

const walkFiles = (directory: string): readonly string[] => {
  const found: string[] = [];
  const walk = (current: string): void => {
    let entries: Dirent[];
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
    for (const entry of entries) {
      const absolute = join(current, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || entry.name === ".git" || entry.name === "tmp") continue;
        walk(absolute);
      } else if (entry.isFile()) {
        found.push(absolute);
      }
    }
  };
  walk(directory);
  return found;
};

const outputDigestMap = (packageDirectory: string): Readonly<Record<string, string>> | undefined => {
  const dist = join(packageDirectory, "dist");
  try {
    if (!statSync(dist).isDirectory()) return undefined;
  } catch {
    return undefined;
  }
  const files = walkFiles(dist);
  const map: Record<string, string> = {};
  for (const file of files) {
    map[toPosix(relativePath(dist, file))] = sha256File(file);
  }
  return map;
};

const workspaceDependencyDirectories = (
  root: string,
  packageDirectory: string,
): readonly { readonly name: string; readonly directory: string }[] => {
  const manifest = readPackageJson(join(packageDirectory, "package.json"));
  if (manifest === undefined) return [];
  const dependencyNames = new Set<string>();
  for (const field of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
    const value = manifest[field];
    if (!isRecord(value)) continue;
    for (const name of Object.keys(value)) dependencyNames.add(name);
  }
  if (dependencyNames.size === 0) return [];
  const workspaceByName = new Map<string, string>();
  let packageEntries: Dirent[];
  try {
    packageEntries = readdirSync(join(root, "packages"), { withFileTypes: true });
  } catch {
    return [];
  }
  for (const entry of packageEntries) {
    if (!entry.isDirectory()) continue;
    const directory = join(root, "packages", entry.name);
    const name = readPackageJson(join(directory, "package.json"))?.name;
    if (typeof name === "string") workspaceByName.set(name, directory);
  }
  const dependencies: { name: string; directory: string }[] = [];
  for (const name of [...dependencyNames].sort()) {
    const directory = workspaceByName.get(name);
    if (directory !== undefined) dependencies.push({ name, directory });
  }
  return dependencies;
};

const tsconfigFiles = (root: string): readonly string[] => {
  const found: string[] = [];
  const walk = (current: string): void => {
    let entries: Dirent[];
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
    for (const entry of entries) {
      const absolute = join(current, entry.name);
      if (entry.isDirectory()) {
        if (
          entry.name === "node_modules" ||
          entry.name === ".git" ||
          entry.name === "tmp" ||
          entry.name === "dist" ||
          entry.name === "coverage" ||
          entry.name === "doc"
        ) {
          continue;
        }
        walk(absolute);
      } else if (entry.isFile() && /^tsconfig.*\.json$/u.test(entry.name)) {
        found.push(absolute);
      }
    }
  };
  walk(root);
  return found;
};

const manifestFiles = (root: string): readonly string[] => {
  const files: string[] = [];
  if (existsSync(join(root, "package.json"))) files.push(join(root, "package.json"));
  let entries: Dirent[];
  try {
    entries = readdirSync(join(root, "packages"), { withFileTypes: true });
  } catch {
    return files;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const manifest = join(root, "packages", entry.name, "package.json");
    if (existsSync(manifest)) files.push(manifest);
  }
  return files;
};

const inputDigestOf = (
  root: string,
  packageDirectory: string,
  command: readonly string[],
): string => {
  const entries = new Map<string, string>();
  const addFile = (absolute: string, label: string): void => {
    if (!existsSync(absolute)) return;
    try {
      if (!statSync(absolute).isFile()) return;
    } catch {
      return;
    }
    entries.set(label, sha256File(absolute));
  };
  const label = (absolute: string): string => {
    const shown = toPosix(relativePath(root, absolute));
    return shown.startsWith("..") ? basename(absolute) : shown;
  };

  for (const file of walkFiles(join(packageDirectory, "src"))) {
    addFile(file, label(file));
  }
  addFile(join(packageDirectory, "package.json"), label(join(packageDirectory, "package.json")));
  for (const manifest of manifestFiles(root)) addFile(manifest, label(manifest));
  addFile(join(root, "pnpm-lock.yaml"), "pnpm-lock.yaml");
  for (const file of tsconfigFiles(root)) addFile(file, label(file));
  addFile(join(root, "scripts/checks/exports-parity.ts"), "scripts/checks/exports-parity.ts");

  for (const dependency of workspaceDependencyDirectories(root, packageDirectory)) {
    const outputs = outputDigestMap(dependency.directory);
    if (outputs === undefined) {
      entries.set(`dep-dist:${dependency.name}`, "missing");
    } else {
      for (const [path, digest] of Object.entries(outputs)) {
        entries.set(`dep-dist:${dependency.name}:${path}`, digest);
      }
    }
  }

  const hash = createHash("sha256");
  hash.update(`package:${label(packageDirectory)}\n`);
  hash.update(`command:${command.join(" ")}\n`);
  for (const key of [...entries.keys()].sort()) {
    hash.update(key);
    hash.update("\u0000");
    hash.update(entries.get(key) ?? "");
    hash.update("\n");
  }
  return hash.digest("hex");
};

const stateFileFor = (invocation: ScratchInvocation, packageRelative: string): string =>
  join(
    stateDirectoryOf(invocation.scratchBase, {
      pid: invocation.marker.ownerPid,
      startedMs: invocation.marker.ownerStartedMs,
    }),
    `${packageRelative.replace(/[^A-Za-z0-9._-]/gu, "_")}.json`,
  );

const readState = (path: string): PackageState | undefined => {
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (!isRecord(parsed)) return undefined;
    if (parsed.version !== STATE_VERSION) return undefined;
    if (typeof parsed.package !== "string") return undefined;
    if (typeof parsed.inputDigest !== "string") return undefined;
    if (!isRecord(parsed.outputs)) return undefined;
    const outputs: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed.outputs)) {
      if (typeof value !== "string") return undefined;
      outputs[key] = value;
    }
    return {
      version: STATE_VERSION,
      package: parsed.package,
      inputDigest: parsed.inputDigest,
      outputs,
    };
  } catch {
    return undefined;
  }
};

const writeState = (path: string, state: PackageState): void => {
  ensurePrivateDirectory(dirname(path));
  writePrivateFile(path, `${JSON.stringify(state)}\n`);
};

const outputsEqual = (
  left: Readonly<Record<string, string>>,
  right: Readonly<Record<string, string>> | undefined,
): boolean => {
  if (right === undefined) return false;
  const leftKeys = Object.keys(left).sort();
  const rightKeys = Object.keys(right).sort();
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every((key, index) => key === rightKeys[index] && left[key] === right[key]);
};

const runPackageBuild = (args: readonly string[]): number => {
  const separator = args.indexOf("--");
  if (separator < 0) {
    process.stderr.write("usage: build-once run --package <dir> -- <build command...>\n");
    return 2;
  }
  const options = args.slice(0, separator);
  const packageIndex = options.indexOf("--package");
  const inlinePackage = options.find((arg) => arg.startsWith("--package="));
  let packageArgument: string | undefined;
  if (inlinePackage !== undefined) {
    packageArgument = inlinePackage.slice("--package=".length);
    if (packageArgument.length === 0) packageArgument = undefined;
  } else if (packageIndex >= 0) {
    packageArgument = options[packageIndex + 1];
  }
  if (packageArgument === undefined || packageArgument.length === 0) {
    process.stderr.write("build-once run: --package <dir> is required\n");
    return 2;
  }
  const commandArgs = args.slice(separator + 1);
  const [file, ...rest] = commandArgs;
  if (file === undefined || file.length === 0) {
    process.stderr.write("build-once run: the original build command is required after --\n");
    return 2;
  }
  const command = [file, ...rest];

  const cwd = process.cwd();
  const packageDirectory = resolve(cwd, packageArgument);
  if (!existsSync(join(packageDirectory, "package.json"))) {
    process.stderr.write("build-once run: --package must name a directory with package.json\n");
    return 2;
  }
  const root = findTargetRepoRoot(cwd);
  const scratchBase = resolveScratchBase(root);
  const envToken = process.env[TOKEN_ENV];
  const providedToken = envToken !== undefined && envToken.length > 0 ? envToken : undefined;
  let invocation = scratchBase === undefined ? undefined : activeInvocation(scratchBase);
  if (invocation === undefined) {
    if (readBootSeconds() === undefined) {
      logLine("build-once: marker discovery unavailable (/proc); building directly");
    } else if (providedToken === undefined && scratchBase !== undefined) {
      openRootMarker(scratchBase, root);
      invocation = activeInvocation(scratchBase);
    }
  }
  const packageRelative = packageRelativePath(root, packageDirectory);
  let recordedInputDigest: string | undefined;

  if (invocation !== undefined) {
    const inputDigest = inputDigestOf(root, packageDirectory, command);
    const currentOutputs = outputDigestMap(packageDirectory);
    recordedInputDigest = inputDigest;
    const statePath = stateFileFor(invocation, packageRelative);
    const state = readState(statePath);
    if (
      state !== undefined &&
      state.package === packageRelative &&
      state.inputDigest === inputDigest &&
      outputsEqual(state.outputs, currentOutputs) &&
      currentOutputs !== undefined &&
      Object.keys(currentOutputs).length > 0
    ) {
      logLine(`build-once: reuse ${packageRelative}`);
      return 0;
    }
    const reason =
      state === undefined
        ? "first build in invocation"
        : state.inputDigest !== inputDigest
          ? "input changed"
          : "output missing or corrupt";
    logLine(`build-once: rebuild ${packageRelative} (${reason})`);
  } else {
    logLine(`build-once: build ${packageRelative} (no validated invocation)`);
  }

  const result = spawnSync(file, [...rest], { cwd, stdio: "inherit", env: process.env });
  const status = result.error !== undefined ? 1 : (result.status ?? 1);
  if (status === 0) {
    if (invocation !== undefined && recordedInputDigest !== undefined) {
      const outputs = outputDigestMap(packageDirectory) ?? {};
      writeState(stateFileFor(invocation, packageRelative), {
        version: STATE_VERSION,
        package: packageRelative,
        inputDigest: recordedInputDigest,
        outputs,
      });
    }
    return 0;
  }
  if (invocation !== undefined) {
    rmSync(stateFileFor(invocation, packageRelative), { force: true });
  }
  return status;
};

const openRootMarker = (scratchBase: string, root: string): void => {
  pruneStaleInvocations(scratchBase);
  const owner = findPnpmCheckAncestor(root);
  if (owner === undefined) return;
  const token = randomBytes(24).toString("hex");
  writeMarker(scratchBase, owner, token, "root");
};

const openRoot = (): number => {
  const root = findTargetRepoRoot(process.cwd());
  const scratchBase = resolveScratchBase(root);
  if (scratchBase === undefined) return 0;
  if (readBootSeconds() === undefined) return 0;
  openRootMarker(scratchBase, root);
  return 0;
};

const closeRoot = (): number => {
  const root = findTargetRepoRoot(process.cwd());
  const scratchBase = resolveScratchBase(root);
  if (scratchBase === undefined) return 0;
  pruneStaleInvocations(scratchBase);
  const owner = findPnpmCheckAncestor(root);
  if (owner === undefined) return 0;
  rmSync(invocationsRoot(scratchBase) + sep + invocationKey(owner), {
    recursive: true,
    force: true,
  });
  return 0;
};

export const main = (argv: readonly string[]): number => {
  const subcommand = argv[0];
  switch (subcommand) {
    case "open-root":
      return openRoot();
    case "close":
      return closeRoot();
    case "run":
      return runPackageBuild(argv.slice(1));
    default:
      process.stderr.write("build-once: expected one of open-root, close or run\n");
      return 2;
  }
};

if (import.meta.main) {
  process.exit(main(process.argv.slice(2)));
}
