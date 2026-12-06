/**
 * AC-01 / PROOF-01 / TC-01 — the committed lane harness configuration confines
 * a lane to its checkout, its worktree and the product's state root.
 *
 * The fixture reads `.opencode/opencode.jsonc` as DATA and evaluates its V2
 * `permissions` rules with the documented harness semantics:
 *
 * - rules are ordered and the last matching rule wins;
 * - `action` and `resource` use whole-value wildcards (`*` matches zero or more
 *   characters including `/`, `?` matches exactly one);
 * - a leading `~`, `~/`, `$HOME` or `$HOME/` on an `external_directory`,
 *   `read` or `edit` resource is home-expanded when configuration loads;
 * - a path outside the active Location/worktree is checked against
 *   `external_directory` before its `read`/`edit` rules, and before a
 *   `glob`/`grep` external search path, and a denial names the canonical
 *   external directory boundary (`<dir>/*`).
 *
 * It does not spawn the harness binary and it never reads the live state
 * directory: the lane, home and state-root paths below are fixture strings.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join, posix } from "node:path";

const ROOT = process.cwd();
const CONFIG_PATH = join(ROOT, ".opencode", "opencode.jsonc");

// Built from segments so the source carries no absolute user-path literal.
const HOME = posix.join("/", "home", "acceptance");
const WORKTREE = posix.join(HOME, "worktrees", "GH-427");
const STATE_ROOT = posix.join(HOME, ".jaiship-state");

type Effect = "allow" | "deny" | "ask";

type Rule = {
  readonly action: string;
  readonly resource: string;
  readonly effect: Effect;
};

type Verdict = {
  readonly effect: Effect;
  readonly action: string;
  readonly resource: string;
};

/** The declared V2 base policy every agent starts with (ordered). */
const BASE_POLICY: readonly Rule[] = [
  { action: "*", resource: "*", effect: "allow" },
  { action: "read", resource: "*.env", effect: "ask" },
  { action: "read", resource: "*.env.*", effect: "ask" },
  { action: "read", resource: "*.env.example", effect: "allow" },
];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Strip `//` and block comments from JSONC without touching comment markers
 * inside string literals (the file carries URLs and env references).
 */
const stripJsonComments = (text: string): string => {
  let out = "";
  let inString = false;
  let escaped = false;
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    const next = text[index + 1];
    if (inString) {
      out += char;
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      index += 1;
      continue;
    }
    if (char === '"') {
      inString = true;
      out += char;
      index += 1;
      continue;
    }
    if (char === "/" && next === "/") {
      while (index < text.length && text[index] !== "\n") index += 1;
      continue;
    }
    if (char === "/" && next === "*") {
      index += 2;
      while (index < text.length && !(text[index] === "*" && text[index + 1] === "/")) {
        index += 1;
      }
      index += 2;
      continue;
    }
    out += char;
    index += 1;
  }
  return out;
};

const readPermissions = (): readonly Rule[] => {
  const parsed: unknown = JSON.parse(stripJsonComments(readFileSync(CONFIG_PATH, "utf8")));
  if (!isRecord(parsed)) throw new Error("the committed harness configuration is not an object");
  const raw = parsed.permissions;
  if (raw === undefined) return [];
  if (!Array.isArray(raw))
    throw new Error("the committed permissions block is not an ordered array");
  const rules: Rule[] = [];
  for (const entry of raw) {
    if (!isRecord(entry)) throw new Error("every permission rule must be an object");
    const { action, resource, effect } = entry;
    if (typeof action !== "string" || typeof resource !== "string") {
      throw new Error("every permission rule must name a string action and resource");
    }
    if (effect !== "allow" && effect !== "deny" && effect !== "ask") {
      throw new Error(`permission effect ${String(effect)} is not allow, deny or ask`);
    }
    rules.push({ action, resource, effect });
  }
  return rules;
};

const expandHome = (resource: string): string => {
  if (resource === "~") return HOME;
  if (resource.startsWith("~/")) return `${HOME}/${resource.slice(2)}`;
  if (resource === "$HOME") return HOME;
  if (resource.startsWith("$HOME/")) return `${HOME}/${resource.slice(6)}`;
  return resource;
};

const HOME_EXPANDED_ACTIONS = new Set(["external_directory", "read", "edit"]);

const effectiveRules = (): readonly Rule[] => {
  const configured = readPermissions().map((rule) => ({
    ...rule,
    resource: HOME_EXPANDED_ACTIONS.has(rule.action) ? expandHome(rule.resource) : rule.resource,
  }));
  return [...BASE_POLICY, ...configured];
};

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const wildcardMatches = (pattern: string, value: string): boolean => {
  let source = "^";
  for (const char of pattern) {
    if (char === "*") source += ".*";
    else if (char === "?") source += ".";
    else source += escapeRegExp(char);
  }
  source += "$";
  return new RegExp(source, "s").test(value);
};

const evaluateAction = (rules: readonly Rule[], action: string, resource: string): Verdict => {
  let matched: Rule | undefined;
  for (const rule of rules) {
    if (wildcardMatches(rule.action, action) && wildcardMatches(rule.resource, resource)) {
      matched = rule;
    }
  }
  return { effect: matched?.effect ?? "ask", action, resource };
};

const canonical = (value: string): string => posix.normalize(expandHome(value));

const isInside = (candidate: string, root: string): boolean =>
  candidate === root || candidate.startsWith(`${root}/`);

/** A path is external when it is outside both this worktree and the state root. */
const isExternal = (candidate: string): boolean =>
  !isInside(candidate, WORKTREE) && !isInside(candidate, STATE_ROOT);

const fileBoundary = (path: string): string => `${posix.dirname(path)}/*`;

const directoryBoundary = (path: string): string => {
  const trimmed = path.endsWith("/") ? path.slice(0, -1) : path;
  return `${trimmed}/*`;
};

const globBoundary = (pattern: string): string => {
  const prefix = pattern.split(/[*?]/, 1)[0] ?? pattern;
  return directoryBoundary(prefix.endsWith("/") ? prefix.slice(0, -1) : prefix);
};

type PathQuery =
  | { readonly action: "read" | "edit"; readonly path: string }
  | { readonly action: "glob"; readonly searchPath: string; readonly pattern: string }
  | { readonly action: "grep"; readonly searchPath: string; readonly regex: string };

/**
 * Evaluate one path-bearing permission call: an external target is checked
 * against `external_directory` first and the denial names that boundary;
 * otherwise the tool's own rules decide.
 */
const evaluatePath = (query: PathQuery): Verdict => {
  const rules = effectiveRules();
  const target = query.action === "read" || query.action === "edit" ? query.path : query.searchPath;
  const canonicalTarget = canonical(target);
  if (isExternal(canonicalTarget)) {
    const boundary =
      query.action === "glob"
        ? globBoundary(canonicalTarget)
        : query.action === "grep"
          ? directoryBoundary(canonicalTarget)
          : fileBoundary(canonicalTarget);
    const external = evaluateAction(rules, "external_directory", boundary);
    if (external.effect !== "allow") return external;
  }
  if (query.action === "glob") return evaluateAction(rules, "glob", query.pattern);
  if (query.action === "grep") return evaluateAction(rules, "grep", query.regex);
  return evaluateAction(rules, query.action, canonicalTarget);
};

const expectDeniedExternal = (verdict: Verdict, directory: string): void => {
  expect(verdict.effect).toBe("deny");
  expect(verdict.action).toBe("external_directory");
  expect(verdict.resource.endsWith("/*")).toBe(true);
  expect(verdict.resource).toContain(directory);
};

describe("AC-01 a lane's committed configuration confines read, glob and grep", () => {
  test("a read outside the worktree and the state root is denied naming the directory", () => {
    const verdict = evaluatePath({
      action: "read",
      path: posix.join(HOME, "other-project", "src", "index.ts"),
    });
    expectDeniedExternal(verdict, "other-project");
  });

  test("a glob with an external search path is denied naming the directory", () => {
    const verdict = evaluatePath({
      action: "glob",
      searchPath: posix.join(HOME, "other-project"),
      pattern: "**/*.ts",
    });
    expectDeniedExternal(verdict, "other-project");
  });

  test("a grep with an external search path is denied naming the directory", () => {
    const verdict = evaluatePath({
      action: "grep",
      searchPath: posix.join(HOME, "other-project"),
      regex: "PRIVATE_KEY",
    });
    expectDeniedExternal(verdict, "other-project");
  });

  test("a read inside the worktree is allowed", () => {
    const verdict = evaluatePath({
      action: "read",
      path: posix.join(WORKTREE, "src", "app.ts"),
    });
    expect(verdict.effect).toBe("allow");
  });

  test("a read inside the worktree's temporary directory is allowed", () => {
    const verdict = evaluatePath({
      action: "read",
      path: posix.join(WORKTREE, "tmp", "battery.log"),
    });
    expect(verdict.effect).toBe("allow");
  });

  test("a read under the product state root is allowed", () => {
    const verdict = evaluatePath({
      action: "read",
      path: posix.join(STATE_ROOT, "jaiship", "state.db"),
    });
    expect(verdict.effect).toBe("allow");
  });

  test("a glob and a grep inside the worktree are allowed", () => {
    const glob = evaluatePath({
      action: "glob",
      searchPath: posix.join(WORKTREE, "src"),
      pattern: "**/*.ts",
    });
    expect(glob.effect).toBe("allow");
    const grep = evaluatePath({
      action: "grep",
      searchPath: posix.join(WORKTREE, "src"),
      regex: "export",
    });
    expect(grep.effect).toBe("allow");
  });

  test("an edit outside the boundary is denied naming the directory", () => {
    const verdict = evaluatePath({
      action: "edit",
      path: posix.join(HOME, "other-project", "README.md"),
    });
    expectDeniedExternal(verdict, "other-project");
  });

  test("an edit to the state root is denied by the state-root edit rule", () => {
    const verdict = evaluatePath({
      action: "edit",
      path: posix.join(STATE_ROOT, "jaiship", "state.db"),
    });
    expect(verdict.effect).toBe("deny");
    expect(verdict.action).toBe("edit");
    expect(verdict.resource).toContain(".jaiship-state");
  });
});

describe("AC-01 negative and boundary vectors a security change carries", () => {
  test("a .. traversal that resolves outside the worktree is denied", () => {
    const verdict = evaluatePath({
      action: "read",
      path: posix.join(WORKTREE, "..", "..", "other-project", "file.ts"),
    });
    expectDeniedExternal(verdict, "other-project");
  });

  test("an absolute path under the home directory that is not the state root is denied", () => {
    const verdict = evaluatePath({
      action: "read",
      path: posix.join(HOME, "Documents", "notes.md"),
    });
    expectDeniedExternal(verdict, "Documents");
  });

  test("a .env read inside the worktree keeps the harness ask default", () => {
    const verdict = evaluatePath({
      action: "read",
      path: posix.join(WORKTREE, ".env"),
    });
    expect(verdict.effect).toBe("ask");
  });

  test("a sibling worktree that is not this lane's is external and denied", () => {
    const verdict = evaluatePath({
      action: "read",
      path: posix.join(HOME, "worktrees", "GH-999", "src", "app.ts"),
    });
    expectDeniedExternal(verdict, "GH-999");
  });
});
