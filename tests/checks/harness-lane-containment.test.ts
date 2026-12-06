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
 *   `external_directory` before its `read`/`edit`/`list` rules, and before a
 *   `glob`/`grep` external search path, and a denial names the canonical
 *   external directory boundary (`<dir>/*`); the state root is outside the
 *   worktree, so it is external too and only a configured `external_directory`
 *   allow reaches it (the base policy's allow does not stand in for one);
 * - a shell command's external working directory and every scanner-inferred
 *   directory are checked against `external_directory` before its `shell`
 *   rules; a command the scanner cannot analyze needs approval for the whole
 *   command and for `external_directory` `*`, so a configured blanket deny
 *   refuses it;
 * - an agent definition's own `permissions:` list is appended after the global
 *   rules (agent rules do not replace the global array), so a later agent rule
 *   with the same action and resource wins.
 *
 * It does not spawn the harness binary and it never reads the live state
 * directory: the lane, home and state-root paths below are fixture strings.
 * The eight agent definitions are read as data (their YAML frontmatter), never
 * executed.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { parse as parseYaml } from "yaml";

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

const coerceRules = (raw: unknown, where: string): readonly Rule[] => {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw new Error(`${where} is not an ordered array`);
  const rules: Rule[] = [];
  for (const entry of raw) {
    if (!isRecord(entry)) throw new Error(`${where}: every permission rule must be an object`);
    const { action, resource, effect } = entry;
    if (typeof action !== "string" || typeof resource !== "string") {
      throw new Error(`${where}: every permission rule must name a string action and resource`);
    }
    if (effect !== "allow" && effect !== "deny" && effect !== "ask") {
      throw new Error(`${where}: permission effect ${String(effect)} is not allow, deny or ask`);
    }
    rules.push({ action, resource, effect });
  }
  return rules;
};

const readPermissions = (): readonly Rule[] => {
  const parsed: unknown = JSON.parse(stripJsonComments(readFileSync(CONFIG_PATH, "utf8")));
  if (!isRecord(parsed)) throw new Error("the committed harness configuration is not an object");
  return coerceRules(parsed.permissions, "the committed permissions block");
};

const expandHome = (resource: string): string => {
  if (resource === "~") return HOME;
  if (resource.startsWith("~/")) return `${HOME}/${resource.slice(2)}`;
  if (resource === "$HOME") return HOME;
  if (resource.startsWith("$HOME/")) return `${HOME}/${resource.slice(6)}`;
  return resource;
};

const HOME_EXPANDED_ACTIONS = new Set(["external_directory", "read", "edit"]);

const expandRules = (rules: readonly Rule[]): readonly Rule[] =>
  rules.map((rule) => ({
    ...rule,
    resource: HOME_EXPANDED_ACTIONS.has(rule.action) ? expandHome(rule.resource) : rule.resource,
  }));

/**
 * Read one agent definition's own `permissions:` list from its YAML
 * frontmatter. The file is data: nothing is executed and the definition's
 * other keys are irrelevant here. OpenCode appends this list after the global
 * rules, so a later agent rule with the same action and resource wins.
 */
const readAgentPermissions = (seat: string): readonly Rule[] => {
  const path = join(ROOT, ".opencode", "agents", `${seat}.md`);
  const text = readFileSync(path, "utf8");
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (frontmatter?.[1] === undefined) {
    throw new Error(`${seat}.md carries no YAML frontmatter`);
  }
  const parsed: unknown = parseYaml(frontmatter[1]);
  if (!isRecord(parsed)) throw new Error(`${seat}.md frontmatter is not an object`);
  return coerceRules(parsed.permissions, `${seat}.md permissions`);
};

/**
 * The configured rules for a seat: the committed block plus the seat's own
 * list, without the harness base policy. A path outside the worktree is
 * external, and the harness checks `external_directory` before the base policy
 * can allow anything, so only a configured rule grants access to it.
 */
const configuredRulesForSeat = (seat?: string): readonly Rule[] => {
  const configured = expandRules(readPermissions());
  const seatRules = seat === undefined ? [] : expandRules(readAgentPermissions(seat));
  return [...configured, ...seatRules];
};

const effectiveRulesForSeat = (seat?: string): readonly Rule[] => [
  ...BASE_POLICY,
  ...configuredRulesForSeat(seat),
];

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

/** A path is external when it is outside this worktree (the state root is too). */
const isExternal = (candidate: string): boolean => !isInside(candidate, WORKTREE);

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
  | { readonly action: "read" | "edit" | "list"; readonly path: string }
  | { readonly action: "glob"; readonly searchPath: string; readonly pattern: string }
  | { readonly action: "grep"; readonly searchPath: string; readonly regex: string };

/**
 * Evaluate one path-bearing permission call: an external target is checked
 * against `external_directory` first and the denial names that boundary;
 * otherwise the tool's own rules decide.
 */
const evaluatePath = (query: PathQuery, seat?: string): Verdict => {
  const configured = configuredRulesForSeat(seat);
  const effective = effectiveRulesForSeat(seat);
  const target = query.action === "glob" || query.action === "grep" ? query.searchPath : query.path;
  const canonicalTarget = canonical(target);
  if (isExternal(canonicalTarget)) {
    const boundary =
      query.action === "glob"
        ? globBoundary(canonicalTarget)
        : query.action === "grep" || query.action === "list"
          ? directoryBoundary(canonicalTarget)
          : fileBoundary(canonicalTarget);
    // The external gate precedes the base policy: only a configured rule grants it.
    const external = evaluateAction(configured, "external_directory", boundary);
    if (external.effect !== "allow") return external;
    // A read or edit of an external path is allowed only by its own configured
    // rule (the state-root allow and deny D1 authors); the base policy does not
    // stand in for it. glob, grep and list carry no committed state-root rule, so
    // their own rule is the base policy's allow, reached after the gate.
    if (query.action === "read" || query.action === "edit") {
      return evaluateAction(configured, query.action, canonicalTarget);
    }
  }
  if (query.action === "glob") return evaluateAction(effective, "glob", query.pattern);
  if (query.action === "grep") return evaluateAction(effective, "grep", query.regex);
  return evaluateAction(effective, query.action, canonicalTarget);
};

const expectDeniedExternal = (verdict: Verdict, directory: string): void => {
  expect(verdict.effect).toBe("deny");
  expect(verdict.action).toBe("external_directory");
  expect(verdict.resource.endsWith("/*")).toBe(true);
  expect(verdict.resource).toContain(directory);
};

type ShellQuery =
  | {
      readonly kind: "analyzed";
      /** The command text names the scanner's input and the `shell` resource. */
      readonly command: string;
      readonly workingDirectory?: string;
      readonly inferredDirectories?: readonly string[];
    }
  | {
      readonly kind: "unanalyzable";
      /** Dynamic evaluation or malformed syntax the scanner cannot infer. */
      readonly command: string;
    };

/**
 * Evaluate a shell permission call with the documented ordering: the command's
 * external working directory and every scanner-inferred directory are checked
 * against `external_directory` before its `shell` rules, and a denial names the
 * external directory boundary. A command the scanner cannot analyze needs
 * approval for the whole command as one `shell` resource and for
 * `external_directory` `*`; against a configured blanket deny that second
 * approval cannot be granted, so the command is refused rather than granted.
 */
const evaluateShell = (query: ShellQuery, seat?: string): Verdict => {
  const configured = configuredRulesForSeat(seat);
  const effective = effectiveRulesForSeat(seat);
  if (query.kind === "unanalyzable") {
    // The whole-command approval also needs `external_directory` `*`, and the
    // external gate precedes the base policy; a configured blanket deny refuses it.
    const external = evaluateAction(configured, "external_directory", "*");
    if (external.effect !== "allow") return external;
    return evaluateAction(effective, "shell", query.command);
  }
  const targets = [
    ...(query.workingDirectory === undefined ? [] : [query.workingDirectory]),
    ...(query.inferredDirectories ?? []),
  ];
  for (const target of targets) {
    const canonicalTarget = canonical(target);
    if (isExternal(canonicalTarget)) {
      const external = evaluateAction(
        configured,
        "external_directory",
        directoryBoundary(canonicalTarget),
      );
      if (external.effect !== "allow") return external;
    }
  }
  return evaluateAction(effective, "shell", query.command);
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

  test("a glob and a grep under the product state root are allowed", () => {
    // The state root is outside the worktree, so it is external: the committed
    // state-root `external_directory` allow grants the gate, and the search
    // action's own rule (the base policy's allow) is reached only after it. The
    // state-root read allow and edit deny are asserted separately.
    const glob = evaluatePath({
      action: "glob",
      searchPath: STATE_ROOT,
      pattern: "**/*.json",
    });
    expect(glob.effect).toBe("allow");
    const grep = evaluatePath({
      action: "grep",
      searchPath: STATE_ROOT,
      regex: "lane",
    });
    expect(grep.effect).toBe("allow");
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

describe("AC-01 the list class confines a directory listing", () => {
  test("an external directory listing is denied naming the directory", () => {
    const verdict = evaluatePath({
      action: "list",
      path: posix.join(HOME, "other-project"),
    });
    expectDeniedExternal(verdict, "other-project");
  });

  test("a listing inside the worktree is allowed", () => {
    const verdict = evaluatePath({
      action: "list",
      path: posix.join(WORKTREE, "src"),
    });
    expect(verdict.effect).toBe("allow");
  });

  test("a listing under the product state root is allowed", () => {
    const verdict = evaluatePath({
      action: "list",
      path: posix.join(STATE_ROOT, "jaiship"),
    });
    expect(verdict.effect).toBe("allow");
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

describe("AC-01 the shell class checks the working directory and scanner-inferred directories", () => {
  test("a shell command whose inferred external directory is outside the boundary is denied naming the directory", () => {
    const verdict = evaluateShell({
      kind: "analyzed",
      command: `find ${posix.join(HOME, "other-project")} -name '*.ts'`,
      workingDirectory: WORKTREE,
      inferredDirectories: [posix.join(HOME, "other-project")],
    });
    expectDeniedExternal(verdict, "other-project");
  });

  test("a shell command whose working directory is external is denied naming the directory", () => {
    // The documented check of a shell command's external working directory,
    // distinct from the scanner-inferred search path above: the working
    // directory itself is outside the boundary.
    const verdict = evaluateShell({
      kind: "analyzed",
      command: "bun build index.ts",
      workingDirectory: posix.join(HOME, "other-project"),
    });
    expectDeniedExternal(verdict, "other-project");
  });

  test("an unanalyzable shell command is refused rather than granted", () => {
    // Dynamic evaluation: the scanner cannot infer directories, so the harness
    // needs the whole-command approval and the `external_directory` `*`
    // approval. Only a rule allowing every directory can grant the second, so
    // a configured blanket deny refuses it.
    const dynamic = evaluateShell({ kind: "unanalyzable", command: 'eval "$LANE_COMMAND"' });
    expect(dynamic.effect).toBe("deny");
    expect(dynamic.action).toBe("external_directory");
    expect(dynamic.resource).toBe("*");

    // Malformed syntax the scanner cannot analyze is refused the same way.
    const malformed = evaluateShell({
      kind: "unanalyzable",
      command: "find other-project -name '*.ts' |",
    });
    expect(malformed.effect).toBe("deny");
    expect(malformed.action).toBe("external_directory");
    expect(malformed.resource).toBe("*");
  });

  test("a shell command entirely inside the worktree is allowed", () => {
    const verdict = evaluateShell({
      kind: "analyzed",
      command: "bun test tests/checks",
      workingDirectory: WORKTREE,
      inferredDirectories: [posix.join(WORKTREE, "tests")],
    });
    expect(verdict.effect).toBe("allow");
  });

  test("a shell command whose working directory is the state root is allowed because shell file mutation is outside the edit action", () => {
    // The permission surface distinguishes the `edit` tool, not a shell
    // command's file operations. A state-root working directory is under the
    // committed state-root `external_directory` allow, so the external gate does
    // not refuse it, and the base policy then allows `shell`. Shell file mutation
    // there is therefore outside the permission model's `edit` action; it is not
    // the declared residual, which is narrower: a shell command whose external
    // path the scanner does not infer, or a nested interpreter it does not
    // descend (AC-01; RSK-02; TDR-0089 D3).
    const verdict = evaluateShell({
      kind: "analyzed",
      command: "sqlite3 state.db '.tables'",
      workingDirectory: STATE_ROOT,
    });
    expect(verdict.effect).toBe("allow");
  });
});

/** The eight seats whose definition declares its own `permissions:` list. */
const SEATS = [
  "ceo-assistant",
  "external-researcher",
  "image-generator",
  "pr-manager",
  "readiness-reviewer",
  "review-feedback-applier",
  "reviewer",
  "toolsmith",
] as const;

/**
 * The four seats whose own list appends `{action: edit, resource: "*",
 * effect: allow}`, which wins over the global state-root edit deny.
 */
const EDIT_ALLOW_SEATS = new Set<string>([
  "readiness-reviewer",
  "review-feedback-applier",
  "reviewer",
  "toolsmith",
]);

describe("AC-01 the external boundary survives every seat's appended permission list", () => {
  test("no seat declares an external_directory action, so the global deny stays the last match", () => {
    for (const seat of SEATS) {
      const declares = readAgentPermissions(seat).some(
        (rule) => rule.action === "external_directory",
      );
      expect(declares).toBe(false);
    }
  });

  test("an external read is still denied for every seat", () => {
    for (const seat of SEATS) {
      const verdict = evaluatePath(
        { action: "read", path: posix.join(HOME, "other-project", "src", "index.ts") },
        seat,
      );
      expectDeniedExternal(verdict, "other-project");
    }
  });

  test("an external glob and grep are still denied for every seat", () => {
    for (const seat of SEATS) {
      const glob = evaluatePath(
        {
          action: "glob",
          searchPath: posix.join(HOME, "other-project"),
          pattern: "**/*.ts",
        },
        seat,
      );
      expectDeniedExternal(glob, "other-project");
      const grep = evaluatePath(
        {
          action: "grep",
          searchPath: posix.join(HOME, "other-project"),
          regex: "PRIVATE_KEY",
        },
        seat,
      );
      expectDeniedExternal(grep, "other-project");
    }
  });

  test("no seat declares a list action, so the external directory listing deny stays the last match", () => {
    for (const seat of SEATS) {
      const declares = readAgentPermissions(seat).some((rule) => rule.action === "list");
      expect(declares).toBe(false);
    }
  });

  test("an external directory listing is still denied for every seat", () => {
    for (const seat of SEATS) {
      const verdict = evaluatePath(
        { action: "list", path: posix.join(HOME, "other-project") },
        seat,
      );
      expectDeniedExternal(verdict, "other-project");
    }
  });

  test("a shell command whose scanner-inferred directory is external is still denied for every seat", () => {
    for (const seat of SEATS) {
      const verdict = evaluateShell(
        {
          kind: "analyzed",
          command: `find ${posix.join(HOME, "other-project")} -name '*.ts'`,
          workingDirectory: WORKTREE,
          inferredDirectories: [posix.join(HOME, "other-project")],
        },
        seat,
      );
      expectDeniedExternal(verdict, "other-project");
    }
  });

  test("the state-root edit deny is overridden only for the four seats whose list allows edit *", () => {
    const stateFile = posix.join(STATE_ROOT, "jaiship", "state.db");
    for (const seat of SEATS) {
      const verdict = evaluatePath({ action: "edit", path: stateFile }, seat);
      if (EDIT_ALLOW_SEATS.has(seat)) {
        expect(verdict.effect).toBe("allow");
      } else {
        expect(verdict.effect).toBe("deny");
        expect(verdict.action).toBe("edit");
        expect(verdict.resource).toContain(".jaiship-state");
      }
    }
  });
});
