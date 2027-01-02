import { homedir } from "node:os";
import { posix } from "node:path";

const PLUGIN_ID = "lane-containment";
const DEFAULT_BOUND_MS = 2_700_000;
const STATE_ROOT_DIRECTORY = ".jaiship-state";
const WORKTREES_DIRECTORY = "worktrees";
const DEVICE_PATHS: readonly string[] = ["/dev/null"];

const SHELL_ABSOLUTE_MESSAGE =
  "LANE_BOUNDARY(GH-468): shell command references an absolute path outside the worktree boundary";
const SHELL_TRAVERSAL_MESSAGE =
  "LANE_BOUNDARY(GH-468): shell command traverses outside the worktree boundary";
const GLOB_ABSOLUTE_MESSAGE =
  "LANE_BOUNDARY(GH-468): glob pattern targets an absolute path outside the worktree boundary";
const GLOB_TRAVERSAL_MESSAGE =
  "LANE_BOUNDARY(GH-468): glob pattern traverses outside the worktree boundary";
const TOKEN_SUFFIX = " (token: ";

type PermissionEvaluateInput = {
  action: string;
  resources?: unknown;
  resource?: unknown;
  effect?: unknown;
  message?: unknown;
  [key: string]: unknown;
};

type PermissionApi = {
  hook(name: "evaluate", handler: (input: PermissionEvaluateInput) => void): void;
};

type ToolExecContext = {
  signal?: AbortSignal;
  [key: string]: unknown;
};

type ToolExecute = (args: unknown, execCtx: ToolExecContext) => unknown;

type ToolDefinition = {
  execute: ToolExecute;
  [key: string]: unknown;
};

type ToolRegistry = {
  list?: () => unknown;
  get?: (name: string) => ToolDefinition | undefined;
  update?: (name: string, updater: (tool: ToolDefinition) => ToolDefinition | void) => void;
  [key: string]: unknown;
};

export type LaneContainmentPluginContext = {
  location: { directory: string };
  permission: PermissionApi;
  tool: {
    transform(transformer: (registry: ToolRegistry) => ToolRegistry): void;
  };
  [key: string]: unknown;
};

export type LaneContainmentPlugin = {
  readonly id: typeof PLUGIN_ID;
  setup(ctx: LaneContainmentPluginContext): void;
};

type TokenForm = "absolute" | "traversal";

const SEGMENT_SEPARATOR = /[;&|\r\n]+/;
const TOKEN_SEPARATOR = /[\s"'`<>()=]+/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isSameOrInside = (candidate: string, root: string): boolean =>
  candidate === root || candidate.startsWith(`${root}/`);

const tokenizeSegments = (text: string): string[][] =>
  text
    .split(SEGMENT_SEPARATOR)
    .map((segment) => segment.split(TOKEN_SEPARATOR).filter((token) => token.length > 0))
    .filter((tokens) => tokens.length > 0);

const isSlashOnly = (token: string): boolean => /^\/+$/.test(token);

const isOption = (token: string): boolean => token.startsWith("-") && token.length > 1;

const isOperatorLikeSlash = (tokens: readonly string[], index: number): boolean => {
  const next = tokens[index + 1];
  if (next !== undefined && !isOption(next)) return true;
  if (index < 2) return false;
  const previous = tokens[index - 1];
  return previous !== undefined && !isOption(previous);
};

const isAbsoluteOrHomeRelative = (token: string): boolean =>
  token.startsWith("/") ||
  token.startsWith("~") ||
  token === "$HOME" ||
  token.startsWith("$HOME/") ||
  token === "${HOME}" ||
  token.startsWith("${HOME}/");

const hasTraversalSegment = (token: string): boolean =>
  token.split("/").some((segment) => segment === "..");

const formOfToken = (
  token: string,
  segmentTokens: readonly string[],
  index: number,
): TokenForm | null => {
  if (isSlashOnly(token)) {
    return isOperatorLikeSlash(segmentTokens, index) ? null : "absolute";
  }
  if (isAbsoluteOrHomeRelative(token)) return "absolute";
  if (hasTraversalSegment(token)) return "traversal";
  return null;
};

const expandHomeToken = (token: string, homeDirectory: string): string | null => {
  if (token === "~") return homeDirectory;
  if (token.startsWith("~/")) return posix.join(homeDirectory, token.slice(2));
  if (token.startsWith("~")) return posix.join(homeDirectory, token.slice(1));
  if (token === "$HOME") return homeDirectory;
  if (token.startsWith("$HOME/")) return posix.join(homeDirectory, token.slice(6));
  if (token === "${HOME}") return homeDirectory;
  if (token.startsWith("${HOME}/")) return posix.join(homeDirectory, token.slice(8));
  return null;
};

const resolveToken = (token: string, activeDirectory: string, homeDirectory: string): string => {
  const homeExpanded = expandHomeToken(token, homeDirectory);
  if (homeExpanded !== null) return posix.normalize(homeExpanded);
  if (token.startsWith("/")) return posix.normalize(token);
  return posix.normalize(posix.join(activeDirectory, token));
};

const denyWithToken = (input: PermissionEvaluateInput, base: string, token: string): void => {
  input.effect = "deny";
  input.message = `${base}${TOKEN_SUFFIX}${token})`;
};

const isDeclaredTarget = (
  target: string,
  activeDirectory: string,
  stateRoot: string,
  worktreesRoot: string,
): boolean => {
  if (DEVICE_PATHS.includes(target)) return true;
  if (isSameOrInside(target, activeDirectory)) return true;
  if (!isSameOrInside(target, stateRoot)) return false;
  if (isSameOrInside(target, worktreesRoot)) return false;
  return true;
};

const resourcesOf = (input: PermissionEvaluateInput): readonly string[] => {
  const resources: string[] = [];
  if (Array.isArray(input.resources)) {
    for (const resource of input.resources) {
      if (typeof resource === "string") resources.push(resource);
    }
  } else if (typeof input.resources === "string") {
    resources.push(input.resources);
  }
  if (typeof input.resource === "string") resources.push(input.resource);
  return resources;
};

const evaluatePermission = (
  input: PermissionEvaluateInput,
  activeDirectory: string,
  homeDirectory: string,
): void => {
  if (input.action !== "shell" && input.action !== "glob") return;
  const isShell = input.action === "shell";
  const stateRoot = posix.join(homeDirectory, STATE_ROOT_DIRECTORY);
  const worktreesRoot = posix.join(stateRoot, WORKTREES_DIRECTORY);
  let firstAbsoluteEscape: string | null = null;
  let firstTraversalEscape: string | null = null;
  for (const resource of resourcesOf(input)) {
    for (const segmentTokens of tokenizeSegments(resource)) {
      for (let index = 0; index < segmentTokens.length; index += 1) {
        const token = segmentTokens[index];
        if (token === undefined) continue;
        const form = formOfToken(token, segmentTokens, index);
        if (form === null) continue;
        const resolved = resolveToken(token, activeDirectory, homeDirectory);
        if (isDeclaredTarget(resolved, activeDirectory, stateRoot, worktreesRoot)) continue;
        if (form === "absolute") {
          if (firstAbsoluteEscape === null) firstAbsoluteEscape = token;
        } else if (firstTraversalEscape === null) {
          firstTraversalEscape = token;
        }
      }
    }
  }
  if (firstAbsoluteEscape !== null) {
    denyWithToken(
      input,
      isShell ? SHELL_ABSOLUTE_MESSAGE : GLOB_ABSOLUTE_MESSAGE,
      firstAbsoluteEscape,
    );
  } else if (firstTraversalEscape !== null) {
    denyWithToken(
      input,
      isShell ? SHELL_TRAVERSAL_MESSAGE : GLOB_TRAVERSAL_MESSAGE,
      firstTraversalEscape,
    );
  }
};

const collectToolNames = (registry: ToolRegistry): string[] => {
  const names: string[] = [];
  const addName = (value: unknown): void => {
    if (typeof value === "string" && value.length > 0) names.push(value);
    else if (isRecord(value)) {
      if (typeof value.name === "string" && value.name.length > 0) names.push(value.name);
      else if (typeof value.id === "string" && value.id.length > 0) names.push(value.id);
    }
  };
  if (typeof registry.list !== "function") return [];
  let listing: unknown;
  try {
    listing = registry.list();
  } catch {
    return [];
  }
  if (Array.isArray(listing)) {
    for (const entry of listing) {
      if (isRecord(entry)) {
        if (typeof entry.name === "string") addName(entry.name);
        else if (typeof entry.id === "string") addName(entry.id);
        else if (isRecord(entry.tool)) addName(entry.tool);
      } else {
        addName(entry);
      }
    }
  } else if (listing instanceof Map) {
    for (const [key, value] of listing) {
      if (typeof key === "string") addName(key);
      else addName(value);
    }
  } else if (isRecord(listing)) {
    if (Array.isArray(listing.tools)) {
      for (const entry of listing.tools) addName(entry);
    } else if (Array.isArray(listing.items)) {
      for (const entry of listing.items) addName(entry);
    } else {
      for (const key of Object.keys(listing)) addName(key);
    }
  }
  return [...new Set(names)];
};

const wrapToolExecute = (tool: ToolDefinition, toolName: string, boundMs: number): ToolDefinition => {
  const originalExecute = tool.execute;
  if (typeof originalExecute !== "function") return tool;
  const wrappedExecute: ToolExecute = async (args, execCtx) => {
    const context: ToolExecContext = execCtx ?? {};
    const boundController = new AbortController();
    const boundError = new Error(
      `LANE_TOOL_CALL_BOUND(GH-468): ${toolName} call exceeded the ${boundMs} ms tool-call bound`,
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(boundError);
        boundController.abort(boundError);
      }, boundMs);
    });
    const harnessSignal = context.signal;
    const composedSignal =
      harnessSignal instanceof AbortSignal
        ? AbortSignal.any([harnessSignal, boundController.signal])
        : boundController.signal;
    const nextContext: ToolExecContext = { ...context, signal: composedSignal };
    try {
      return await Promise.race([
        Promise.resolve(originalExecute.call(tool, args, nextContext)),
        timeoutPromise,
      ]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  };
  tool.execute = wrappedExecute;
  return tool;
};

const applyToolBound = (registry: ToolRegistry, boundMs: number): ToolRegistry => {
  if (boundMs === 0) return registry;
  if (typeof registry.update !== "function") return registry;
  for (const toolName of collectToolNames(registry)) {
    registry.update(toolName, (tool) => wrapToolExecute(tool, toolName, boundMs));
  }
  return registry;
};

const validateBound = (boundMs: number): void => {
  if (
    typeof boundMs !== "number" ||
    !Number.isFinite(boundMs) ||
    !Number.isInteger(boundMs) ||
    boundMs < 0
  ) {
    throw new RangeError(
      "LANE_TOOL_CALL_BOUND(GH-468): bound must be 0 or a positive integer number of milliseconds",
    );
  }
};

export const createLaneContainmentPlugin = (boundMs: number): LaneContainmentPlugin => {
  validateBound(boundMs);
  return {
    id: PLUGIN_ID,
    setup(ctx: LaneContainmentPluginContext): void {
      const activeDirectory = posix.normalize(ctx.location.directory);
      const homeDirectory = homedir();
      ctx.permission.hook("evaluate", (input) => {
        evaluatePermission(input, activeDirectory, homeDirectory);
      });
      ctx.tool.transform((registry) => applyToolBound(registry, boundMs));
    },
  };
};

const laneContainmentPlugin = createLaneContainmentPlugin(DEFAULT_BOUND_MS);

export default laneContainmentPlugin;
