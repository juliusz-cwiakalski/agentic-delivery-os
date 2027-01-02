/**
 * AC-01 / PROOF-01 / TC-01 — the committed lane harness configuration denies an
 * external read, grep and edit and names the external directory.
 *
 * Delivered scope: GH-427 delivered the external lane boundary and GH-567
 * added the ordered read-side shared host shell-output carve-out. GH-468
 * delivers shell and glob containment and the per-tool-call bound through the
 * committed plugin at `.opencode/plugin/lane-containment.ts` (TDR-0105), a
 * best-effort textual path guard and not a sandbox with no list tool modelled;
 * this suite keeps evaluating the committed permission rules as data and the
 * plugin behavior is covered by the behaviour suites.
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
 *   `external_directory` before its `read`/`edit` rule, and a `grep` search path
 *   is checked the same way before the `grep` rule, and a denial names the
 *   canonical external directory boundary (`<dir>/*`); the state root is outside
 *   the worktree, so it is external too and only a configured
 *   `external_directory` allow reaches it (the base policy's allow does not
 *   stand in for one);
 * - the worktree and its `tmp` are inside the Location, so they are not
 *   external and the tool's own rules decide;
 * - an agent definition's own `permissions:` list is appended after the global
 *   rules (agent rules do not replace the global array), so a later agent rule
 *   with the same action and resource wins.
 *
 * It does not spawn the harness binary and it never reads the live state
 * directory: the lane, home and state-root paths below are fixture strings.
 * The agent definitions are read as data (their YAML frontmatter), never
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
const STATE_ROOT = posix.join(HOME, ".jaiship-state");
const CLONE_KEY = "clone-a";
const WORKTREE = posix.join(STATE_ROOT, "worktrees", CLONE_KEY, "GH-427");
const REPOSITORY_SHARED = posix.join(STATE_ROOT, "projects", CLONE_KEY, "local");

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

/** A path is external when it is outside the active worktree location. */
const isExternalTo = (candidate: string, location: string): boolean =>
  !isInside(candidate, location);

/** The file boundary a read or edit denial names: the containing directory. */
const fileBoundary = (path: string): string => `${posix.dirname(path)}/*`;

/** The search-path boundary a grep denial names: the searched directory. */
const directoryBoundary = (path: string): string => {
  const trimmed = path.endsWith("/") ? path.slice(0, -1) : path;
  return `${trimmed}/*`;
};

type PathQuery =
  | { readonly action: "read" | "edit"; readonly path: string }
  | { readonly action: "grep"; readonly searchPath: string; readonly regex: string };

/**
 * Evaluate one delivered path-bearing permission call. An external target is
 * checked against the committed `external_directory` rules first and the
 * denial names that boundary. Past the gate:
 *
 * - a read or edit is decided by its own committed rule, so a state-root read
 *   needs both the committed `external_directory` allow and the committed
 *   `read` allow (omitting either one fails the cell), and a state-root edit is
 *   decided by the committed `edit` rules;
 * - a grep is decided by the `grep` rule reached after the gate (the base
 *   policy allows it), so the committed gate is load-bearing.
 */
const evaluatePathAt = (location: string, query: PathQuery, seat?: string): Verdict => {
  const configured = configuredRulesForSeat(seat);
  const effective = effectiveRulesForSeat(seat);
  const target = query.action === "grep" ? query.searchPath : query.path;
  const canonicalTarget = canonical(target);
  if (isExternalTo(canonicalTarget, location)) {
    const boundary =
      query.action === "grep" ? directoryBoundary(canonicalTarget) : fileBoundary(canonicalTarget);
    // The external gate precedes the base policy: only a configured rule grants it.
    const external = evaluateAction(configured, "external_directory", boundary);
    if (external.effect !== "allow") return external;
    if (query.action === "read" || query.action === "edit") {
      return evaluateAction(configured, query.action, canonicalTarget);
    }
  }
  if (query.action === "grep") return evaluateAction(effective, "grep", query.regex);
  return evaluateAction(effective, query.action, canonicalTarget);
};

const evaluatePath = (query: PathQuery, seat?: string): Verdict =>
  evaluatePathAt(WORKTREE, query, seat);

const expectDeniedExternal = (verdict: Verdict, directory: string): void => {
  expect(verdict.effect).toBe("deny");
  expect(verdict.action).toBe("external_directory");
  expect(verdict.resource.endsWith("/*")).toBe(true);
  expect(verdict.resource).toContain(directory);
};

describe("AC-01 an external read, grep and edit are denied naming the directory", () => {
  test("a read outside the worktree and the state root is denied naming the directory", () => {
    const verdict = evaluatePath({
      action: "read",
      path: posix.join(HOME, "other-project", "src", "index.ts"),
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

  test("an edit outside the boundary is denied naming the directory", () => {
    const verdict = evaluatePath({
      action: "edit",
      path: posix.join(HOME, "other-project", "README.md"),
    });
    expectDeniedExternal(verdict, "other-project");
  });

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

  test("a sibling managed worktree that is not this lane's is external and denied", () => {
    const verdict = evaluatePath({
      action: "read",
      path: posix.join(STATE_ROOT, "worktrees", "clone-b", "GH-999", "src", "app.ts"),
    });
    expectDeniedExternal(verdict, "clone-b");
  });

  test("a sibling worktree outside the state root is external and denied", () => {
    const verdict = evaluatePath({
      action: "read",
      path: posix.join(HOME, "worktrees", "GH-999", "src", "app.ts"),
    });
    expectDeniedExternal(verdict, "GH-999");
  });
});

describe("AC-01 a read, grep and edit inside the worktree are allowed", () => {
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

  test("a grep inside the worktree is allowed", () => {
    const verdict = evaluatePath({
      action: "grep",
      searchPath: posix.join(WORKTREE, "src"),
      regex: "export",
    });
    expect(verdict.effect).toBe("allow");
  });

  test("a grep inside the worktree's temporary directory is allowed", () => {
    const verdict = evaluatePath({
      action: "grep",
      searchPath: posix.join(WORKTREE, "tmp"),
      regex: "timeout",
    });
    expect(verdict.effect).toBe("allow");
  });

  test("an edit inside the worktree is allowed", () => {
    const verdict = evaluatePath({
      action: "edit",
      path: posix.join(WORKTREE, "src", "app.ts"),
    });
    expect(verdict.effect).toBe("allow");
  });

  test("an edit inside the worktree's temporary directory is allowed", () => {
    const verdict = evaluatePath({
      action: "edit",
      path: posix.join(WORKTREE, "tmp", "scratch.md"),
    });
    expect(verdict.effect).toBe("allow");
  });

  test("a .env read inside the worktree keeps the harness ask default", () => {
    const verdict = evaluatePath({
      action: "read",
      path: posix.join(WORKTREE, ".env"),
    });
    expect(verdict.effect).toBe("ask");
  });
});

describe("AC-01 a read and a grep under the default state root are allowed", () => {
  test("a read under the product state root is allowed through both committed rules", () => {
    // The state root is external, so the committed `external_directory` allow
    // must pass the gate, and the committed `read` allow must then decide the
    // action. Removing either rule fails this cell.
    const verdict = evaluatePath({
      action: "read",
      path: posix.join(STATE_ROOT, "jaiship", "state.db"),
    });
    expect(verdict.effect).toBe("allow");
  });

  test("a grep under the product state root is allowed through the committed external gate", () => {
    // The state root is external: the committed `external_directory` allow must
    // pass the gate before the `grep` rule (the base policy's allow) is reached.
    // Removing the gate fails this cell.
    const verdict = evaluatePath({
      action: "grep",
      searchPath: STATE_ROOT,
      regex: "lane",
    });
    expect(verdict.effect).toBe("allow");
  });

  test("an edit to the state root is denied by the committed state-root edit rule", () => {
    const verdict = evaluatePath({
      action: "edit",
      path: posix.join(STATE_ROOT, "jaiship", "state.db"),
    });
    expect(verdict.effect).toBe("deny");
    expect(verdict.action).toBe("edit");
    expect(verdict.resource).toContain(".jaiship-state");
  });
});

/** The eleven seats whose definition declares its own `permissions:` list. */
const SEATS = [
  "ceo-assistant",
  "coder",
  "contract-author",
  "external-researcher",
  "image-generator",
  "pm",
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
  test("no seat declares an external_directory action or a bare action wildcard allow", () => {
    for (const seat of SEATS) {
      const rules = readAgentPermissions(seat);
      expect(rules.some((rule) => rule.action === "external_directory")).toBe(false);
      expect(rules.some((rule) => rule.action === "*" && rule.effect === "allow")).toBe(false);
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

  test("an external grep is still denied for every seat", () => {
    for (const seat of SEATS) {
      const verdict = evaluatePath(
        {
          action: "grep",
          searchPath: posix.join(HOME, "other-project"),
          regex: "PRIVATE_KEY",
        },
        seat,
      );
      expectDeniedExternal(verdict, "other-project");
    }
  });

  test("an external edit is still denied for every seat", () => {
    for (const seat of SEATS) {
      const verdict = evaluatePath(
        { action: "edit", path: posix.join(HOME, "other-project", "README.md") },
        seat,
      );
      expectDeniedExternal(verdict, "other-project");
    }
  });

  test("the state-root edit denial is truthful per seat", () => {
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

/** The five repository trees the PM seat denies an edit on inside the worktree. */
const PM_EDIT_DENIED_TREES = ["packages", "tests", "scripts", ".opencode", ".ados-claude"] as const;

describe("GH-519 AC-01 the resolved pm edit effect is the declared boundary", () => {
  test("an edit inside the worktree is denied for each of the five trees", () => {
    for (const tree of PM_EDIT_DENIED_TREES) {
      for (const relative of [`${tree}/probe.ts`, `${tree}/nested/probe.ts`]) {
        const verdict = evaluatePath(
          { action: "edit", path: posix.join(WORKTREE, relative) },
          "pm",
        );
        expect(verdict.effect, relative).toBe("deny");
        expect(verdict.action, relative).toBe("edit");
      }
    }
  });

  test("an edit inside the worktree is allowed for doc/changes and tmp", () => {
    for (const path of [
      posix.join(WORKTREE, "doc", "changes", "2026-12", "probe", "chg.md"),
      posix.join(WORKTREE, "tmp", "tmpdir", "notes.txt"),
    ]) {
      const verdict = evaluatePath({ action: "edit", path }, "pm");
      expect(verdict.effect, path).toBe("allow");
    }
  });

  test("a tmp/ segment inside a denied tree resolves deny in both path forms", () => {
    const rules = configuredRulesForSeat("pm");
    for (const path of ["packages/tmp/x", posix.join(WORKTREE, "packages", "tmp", "x")]) {
      const verdict = evaluateAction(rules, "edit", path);
      expect(verdict.effect, path).toBe("deny");
      expect(verdict.action, path).toBe("edit");
    }
    const viaPath = evaluatePath(
      { action: "edit", path: posix.join(WORKTREE, "packages", "tmp", "x") },
      "pm",
    );
    expect(viaPath.effect).toBe("deny");
  });

  test("the allowed roots still resolve allow beside a denied tree segment", () => {
    const rules = configuredRulesForSeat("pm");
    const allowed = [
      "tmp/notes.txt",
      posix.join(WORKTREE, "tmp", "notes.txt"),
      "doc/changes/2026-12/2026-12-13--GH-519--harden-delivery-agent-seats/chg-GH-519-pm-notes.yaml",
      posix.join(
        WORKTREE,
        "doc/changes/2026-12/2026-12-13--GH-519--harden-delivery-agent-seats/chg-GH-519-pm-notes.yaml",
      ),
    ];
    for (const path of allowed) {
      const verdict = evaluateAction(rules, "edit", path);
      expect(verdict.effect, path).toBe("allow");
    }
  });

  test("the external and state-root denials stay true for the pm seat", () => {
    const external = evaluatePath(
      { action: "edit", path: posix.join(HOME, "other-project", "README.md") },
      "pm",
    );
    expectDeniedExternal(external, "other-project");
    const state = evaluatePath(
      { action: "edit", path: posix.join(STATE_ROOT, "jaiship", "state.db") },
      "pm",
    );
    expect(state.effect).toBe("deny");
    expect(state.action).toBe("edit");
    expect(EDIT_ALLOW_SEATS.has("pm")).toBe(false);
  });
});

/** Coder, pm, contract-author and the four edit-* seats (GH-528 AC-08). */
const MANAGED_ACCESS_SEATS = ["coder", "pm", "contract-author", ...EDIT_ALLOW_SEATS] as const;

describe("GH-528 AC-08 the managed worktree and repository-shared local carve-outs", () => {
  test("read, grep and edit of an ordinary own-worktree path are allowed for the named seats", () => {
    const ordinary = posix.join(WORKTREE, "src", "app.ts");
    for (const seat of MANAGED_ACCESS_SEATS) {
      expect(evaluatePath({ action: "read", path: ordinary }, seat).effect, `${seat} read`).toBe(
        "allow",
      );
      expect(
        evaluatePath(
          { action: "grep", searchPath: posix.join(WORKTREE, "src"), regex: "export" },
          seat,
        ).effect,
        `${seat} grep`,
      ).toBe("allow");
      expect(evaluatePath({ action: "edit", path: ordinary }, seat).effect, `${seat} edit`).toBe(
        "allow",
      );
    }
  });

  test("sibling managed worktrees are external_directory-denied for every seat", () => {
    const siblingDirectory = posix.join(STATE_ROOT, "worktrees", "clone-b", "GH-999");
    const siblingFile = posix.join(siblingDirectory, "src", "app.ts");
    for (const seat of SEATS) {
      for (const query of [
        { action: "read", path: siblingFile },
        { action: "edit", path: siblingFile },
      ] as const) {
        const verdict = evaluatePath(query, seat);
        expect(verdict.effect, `${seat} ${query.action}`).toBe("deny");
        expect(verdict.action, `${seat} ${query.action}`).toBe("external_directory");
      }
      const grep = evaluatePath(
        { action: "grep", searchPath: siblingDirectory, regex: "PRIVATE_KEY" },
        seat,
      );
      expect(grep.effect, `${seat} grep`).toBe("deny");
      expect(grep.action, `${seat} grep`).toBe("external_directory");
    }
  });

  test("the repository-shared local scope is readable and editable without opening the state store", () => {
    const localFile = posix.join(REPOSITORY_SHARED, "notes", "shared.md");
    for (const seat of MANAGED_ACCESS_SEATS) {
      expect(evaluatePath({ action: "read", path: localFile }, seat).effect, `${seat} read`).toBe(
        "allow",
      );
      expect(evaluatePath({ action: "edit", path: localFile }, seat).effect, `${seat} edit`).toBe(
        "allow",
      );
    }
    const stateFile = posix.join(STATE_ROOT, "jaiship", "state.db");
    for (const seat of ["coder", "pm", "contract-author"]) {
      expect(evaluatePath({ action: "read", path: stateFile }, seat).effect, `${seat} read`).toBe(
        "allow",
      );
      const edit = evaluatePath({ action: "edit", path: stateFile }, seat);
      expect(edit.effect, `${seat} edit`).toBe("deny");
      expect(edit.action, `${seat} edit`).toBe("edit");
    }
    for (const seat of EDIT_ALLOW_SEATS) {
      expect(evaluatePath({ action: "edit", path: stateFile }, seat).effect, `${seat} edit`).toBe(
        "allow",
      );
    }
  });

  test("managed-worktree .env and .env.* keep the ask default and .env.example stays allowed", () => {
    for (const seat of ["coder", "pm", "contract-author"]) {
      for (const name of [".env", ".env.local"]) {
        const verdict = evaluatePath({ action: "read", path: posix.join(WORKTREE, name) }, seat);
        expect(verdict.effect, `${seat} ${name}`).toBe("ask");
      }
      const example = evaluatePath(
        { action: "read", path: posix.join(WORKTREE, ".env.example") },
        seat,
      );
      expect(example.effect, `${seat} .env.example`).toBe("allow");
    }
    // A seat whose own read allow follows the restated base rules overrides ask.
    expect(
      evaluatePath({ action: "read", path: posix.join(WORKTREE, ".env") }, "readiness-reviewer")
        .effect,
    ).toBe("allow");
  });

  test("explicit worktree roots keep sibling denial and the custom state-root subtree limit", () => {
    const explicitWorktree = posix.join(HOME, "workspace", "worktrees", CLONE_KEY, "GH-427");
    const explicitSibling = posix.join(
      HOME,
      "workspace",
      "worktrees",
      CLONE_KEY,
      "GH-999",
      "src",
      "app.ts",
    );
    for (const query of [
      { action: "read", path: explicitSibling },
      { action: "edit", path: explicitSibling },
    ] as const) {
      const verdict = evaluatePathAt(explicitWorktree, query);
      expect(verdict.effect, query.action).toBe("deny");
      expect(verdict.action, query.action).toBe("external_directory");
      expect(verdict.resource, query.action).toContain("GH-999");
    }

    // An explicit root inside another state-root subtree outside worktrees:
    // readable, edit-denied for coder/pm/contract-author, editable by edit-* seats.
    const customWorktree = posix.join(STATE_ROOT, "custom-root", CLONE_KEY, "GH-427");
    const customFile = posix.join(customWorktree, "src", "app.ts");
    for (const seat of ["coder", "pm", "contract-author"]) {
      expect(
        evaluatePathAt(customWorktree, { action: "read", path: customFile }, seat).effect,
        `${seat} read`,
      ).toBe("allow");
      expect(
        evaluatePathAt(customWorktree, { action: "edit", path: customFile }, seat).effect,
        `${seat} edit`,
      ).toBe("deny");
    }
    for (const seat of EDIT_ALLOW_SEATS) {
      expect(
        evaluatePathAt(customWorktree, { action: "edit", path: customFile }, seat).effect,
        `${seat} edit`,
      ).toBe("allow");
    }
  });
});

/** GH-567 shared host shell-output tree, shared across host sessions and sibling lanes. */
const SHARED_SHELL_TREE = posix.join(HOME, ".local", "share", "opencode", "shell");
const SHARED_SHELL_DIR = posix.join(SHARED_SHELL_TREE, "ses_lane_a");
const SHARED_SHELL_FILE = posix.join(SHARED_SHELL_DIR, "sh_01.out");
const SHARED_SHELL_OTHER_DIR = posix.join(SHARED_SHELL_TREE, "ses_lane_b");
const SHARED_SHELL_OTHER_FILE = posix.join(SHARED_SHELL_OTHER_DIR, "sh_02.out");
const SHARED_SHELL_NON_SH_FILE = posix.join(SHARED_SHELL_DIR, "agent-log.txt");
const SHARED_SHELL_NESTED_NON_SH_FILE = posix.join(SHARED_SHELL_DIR, "logs", "run.txt");
const OPENCODE_OUTSIDE_SHELL_FILE = posix.join(
  HOME,
  ".local",
  "share",
  "opencode",
  "storage",
  "session.json",
);
const MAIN_CHECKOUT = posix.join(HOME, "workspace", "main-checkout");
const MAIN_CHECKOUT_FILE = posix.join(MAIN_CHECKOUT, "src", "app.ts");

/** Seats whose appended `read *` allow wins over the shell-tree read deny. */
const READ_ALLOW_SEATS = new Set<string>([
  ...EDIT_ALLOW_SEATS,
  "external-researcher",
  "image-generator",
]);

/** The five standard read seats whose committed shell-tree read deny stays the verdict. */
const STANDARD_READ_SEATS = [
  "ceo-assistant",
  "coder",
  "contract-author",
  "pm",
  "pr-manager",
] as const;

/** The two seats appending `read *` allow and `edit *` deny (read-only overrides). */
const READ_ONLY_READ_ALLOW_SEATS = ["external-researcher", "image-generator"] as const;

/** The thirteen list-less seats that inherit global rules only. */
const LIST_LESS_SEATS = [
  "acceptance-author",
  "bootstrapper",
  "ceo",
  "committer",
  "decision-advisor",
  "decision-critic",
  "designer",
  "doc-syncer",
  "editor",
  "fixer",
  "image-reviewer",
  "meeting-organizer",
  "runner",
] as const;

const ruleIndex = (
  rules: readonly Rule[],
  action: string,
  resource: string,
  effect: Effect,
): number =>
  rules.findIndex(
    (rule) => rule.action === action && rule.resource === resource && rule.effect === effect,
  );

describe("GH-567 AC-01/PROOF-01/TC-01 the shared host shell-output read carve-out", () => {
  test("the committed block carries the ordered shell-output external, read and edit rules after the existing rules", () => {
    const rules = readPermissions();
    const shellExternalStar = ruleIndex(
      rules,
      "external_directory",
      "~/.local/share/opencode/shell/*",
      "allow",
    );
    const shellExternalGlob = ruleIndex(
      rules,
      "external_directory",
      "~/.local/share/opencode/shell/**",
      "allow",
    );
    const shellReadDenyStar = ruleIndex(rules, "read", "~/.local/share/opencode/shell/*", "deny");
    const shellReadDenyGlob = ruleIndex(rules, "read", "~/.local/share/opencode/shell/**", "deny");
    const shellReadAllowShOut = ruleIndex(
      rules,
      "read",
      "~/.local/share/opencode/shell/*/sh_*.out",
      "allow",
    );
    const shellEditDenyStar = ruleIndex(rules, "edit", "~/.local/share/opencode/shell/*", "deny");
    const shellEditDenyGlob = ruleIndex(rules, "edit", "~/.local/share/opencode/shell/**", "deny");
    const existingLast = ruleIndex(rules, "edit", "~/.jaiship-state/projects/*/local/**", "allow");

    expect(existingLast).toBeGreaterThanOrEqual(0);
    const shellRuleIndices = [
      shellExternalStar,
      shellExternalGlob,
      shellReadDenyStar,
      shellReadDenyGlob,
      shellReadAllowShOut,
      shellEditDenyStar,
      shellEditDenyGlob,
    ];
    for (const index of shellRuleIndices) {
      expect(index).toBeGreaterThan(existingLast);
    }
    expect(shellReadDenyStar).toBeLessThan(shellReadAllowShOut);
    expect(shellReadDenyGlob).toBeLessThan(shellReadAllowShOut);
  });

  test("reading a shared host shell-output sh_*.out file is allowed for every seat through both committed rules", () => {
    for (const seat of SEATS) {
      const configured = configuredRulesForSeat(seat);
      const external = evaluateAction(
        configured,
        "external_directory",
        fileBoundary(SHARED_SHELL_FILE),
      );
      expect(external.effect, `${seat} external gate`).toBe("allow");
      const read = evaluateAction(configured, "read", canonical(SHARED_SHELL_FILE));
      expect(read.effect, `${seat} committed read`).toBe("allow");
      const verdict = evaluatePath({ action: "read", path: SHARED_SHELL_FILE }, seat);
      expect(verdict.effect, `${seat} read`).toBe("allow");
    }
  });

  test("every shell directory under the shared tree is readable across host sessions and sibling lanes", () => {
    for (const seat of SEATS) {
      for (const path of [SHARED_SHELL_FILE, SHARED_SHELL_OTHER_FILE]) {
        const verdict = evaluatePath({ action: "read", path }, seat);
        expect(verdict.effect, `${seat} ${path}`).toBe("allow");
      }
    }
  });
});

describe("GH-567 AC-02/PROOF-02/TC-02 shell-tree restrictions and seat overrides", () => {
  test("a non-sh_*.out read under the shared shell tree is denied for the five declaring standard seats", () => {
    for (const seat of STANDARD_READ_SEATS) {
      for (const path of [SHARED_SHELL_NON_SH_FILE, SHARED_SHELL_NESTED_NON_SH_FILE]) {
        const verdict = evaluatePath({ action: "read", path }, seat);
        expect(verdict.effect, `${seat} ${path}`).toBe("deny");
        expect(verdict.action, `${seat} ${path}`).toBe("read");
        expect(verdict.resource, `${seat} ${path}`).toContain(".local/share/opencode/shell");
      }
    }
  });

  test("a non-sh_*.out read under the shared shell tree is denied for every list-less seat", () => {
    for (const seat of LIST_LESS_SEATS) {
      for (const path of [SHARED_SHELL_NON_SH_FILE, SHARED_SHELL_NESTED_NON_SH_FILE]) {
        const verdict = evaluatePath({ action: "read", path }, seat);
        expect(verdict.effect, `${seat} ${path}`).toBe("deny");
        expect(verdict.action, `${seat} ${path}`).toBe("read");
        expect(verdict.resource, `${seat} ${path}`).toContain(".local/share/opencode/shell");
      }
    }
  });

  test("the six seats appending read * allow resolve a non-sh_*.out read to allow (declared limit)", () => {
    expect(READ_ALLOW_SEATS.size).toBe(6);
    for (const seat of READ_ALLOW_SEATS) {
      const verdict = evaluatePath({ action: "read", path: SHARED_SHELL_NON_SH_FILE }, seat);
      expect(verdict.effect, `${seat} read`).toBe("allow");
    }
  });

  test("the two read-only seats external-researcher and image-generator append read * allow and edit * deny", () => {
    for (const seat of READ_ONLY_READ_ALLOW_SEATS) {
      const rules = expandRules(readAgentPermissions(seat));
      expect(
        rules.some(
          (rule) => rule.action === "read" && rule.resource === "*" && rule.effect === "allow",
        ),
        `${seat} appended read * allow`,
      ).toBe(true);
      expect(
        rules.some(
          (rule) => rule.action === "edit" && rule.resource === "*" && rule.effect === "deny",
        ),
        `${seat} appended edit * deny`,
      ).toBe(true);
      for (const path of [SHARED_SHELL_FILE, SHARED_SHELL_NON_SH_FILE]) {
        expect(evaluatePath({ action: "read", path }, seat).effect, `${seat} read ${path}`).toBe(
          "allow",
        );
        expect(evaluatePath({ action: "edit", path }, seat).effect, `${seat} edit ${path}`).toBe(
          "deny",
        );
      }
    }
  });

  test("editing any file under the shared shell tree is denied for every other seat (declaring and list-less)", () => {
    for (const seat of [...SEATS, ...LIST_LESS_SEATS]) {
      if (EDIT_ALLOW_SEATS.has(seat)) continue;
      for (const path of [SHARED_SHELL_FILE, SHARED_SHELL_NON_SH_FILE]) {
        const verdict = evaluatePath({ action: "edit", path }, seat);
        expect(verdict.effect, `${seat} ${path}`).toBe("deny");
        expect(verdict.action, `${seat} ${path}`).toBe("edit");
        expect(verdict.resource, `${seat} ${path}`).toContain(".local/share/opencode/shell");
      }
    }
  });

  test("the four edit-* seats' appended read * and edit * allow overrides both shell-tree denies (declared limit)", () => {
    expect(EDIT_ALLOW_SEATS.size).toBe(4);
    for (const seat of EDIT_ALLOW_SEATS) {
      for (const path of [SHARED_SHELL_FILE, SHARED_SHELL_NON_SH_FILE]) {
        const read = evaluatePath({ action: "read", path }, seat);
        expect(read.effect, `${seat} read ${path}`).toBe("allow");
        const edit = evaluatePath({ action: "edit", path }, seat);
        expect(edit.effect, `${seat} edit ${path}`).toBe("allow");
      }
    }
  });

  test("a path under ~/.local/share/opencode outside the shell tree stays external_directory-denied for every seat", () => {
    for (const seat of SEATS) {
      for (const query of [
        { action: "read", path: OPENCODE_OUTSIDE_SHELL_FILE },
        { action: "edit", path: OPENCODE_OUTSIDE_SHELL_FILE },
        {
          action: "grep",
          searchPath: posix.dirname(OPENCODE_OUTSIDE_SHELL_FILE),
          regex: "session",
        },
      ] as const) {
        const verdict = evaluatePath(query, seat);
        expectDeniedExternal(verdict, "storage");
      }
    }
  });

  test("grep reaches the shared shell tree through the external gate and base grep allow for every seat", () => {
    for (const seat of SEATS) {
      const boundary = directoryBoundary(canonical(SHARED_SHELL_DIR));
      const external = evaluateAction(configuredRulesForSeat(seat), "external_directory", boundary);
      expect(external.effect, `${seat} external gate`).toBe("allow");
      const verdict = evaluatePath(
        { action: "grep", searchPath: SHARED_SHELL_DIR, regex: "sh_" },
        seat,
      );
      expect(verdict.effect, `${seat} grep`).toBe("allow");
    }
  });
});

describe("GH-567 AC-03/PROOF-03/TC-03 preserved sibling, main-checkout, /tmp, state-store and env refusals", () => {
  test("sibling managed worktree read, edit and grep stay external_directory-denied for every seat", () => {
    const siblingDirectory = posix.join(STATE_ROOT, "worktrees", "clone-b", "GH-999");
    const siblingFile = posix.join(siblingDirectory, "src", "app.ts");
    for (const seat of SEATS) {
      for (const query of [
        { action: "read", path: siblingFile },
        { action: "edit", path: siblingFile },
      ] as const) {
        const verdict = evaluatePath(query, seat);
        expect(verdict.effect, `${seat} ${query.action}`).toBe("deny");
        expect(verdict.action, `${seat} ${query.action}`).toBe("external_directory");
      }
      const grep = evaluatePath(
        { action: "grep", searchPath: siblingDirectory, regex: "PRIVATE_KEY" },
        seat,
      );
      expect(grep.effect, `${seat} grep`).toBe("deny");
      expect(grep.action, `${seat} grep`).toBe("external_directory");
    }
  });

  test("main-checkout read and edit stay external_directory-denied for every seat", () => {
    for (const seat of SEATS) {
      for (const query of [
        { action: "read", path: MAIN_CHECKOUT_FILE },
        { action: "edit", path: MAIN_CHECKOUT_FILE },
      ] as const) {
        const verdict = evaluatePath(query, seat);
        expectDeniedExternal(verdict, "main-checkout");
      }
    }
  });

  test("/tmp and /tmp/opencode read and edit stay external_directory-denied for every seat", () => {
    for (const seat of SEATS) {
      for (const path of ["/tmp/lane-probe.txt", "/tmp/opencode/lane-probe.md"]) {
        for (const action of ["read", "edit"] as const) {
          const verdict = evaluatePath({ action, path }, seat);
          expectDeniedExternal(verdict, posix.dirname(path));
        }
      }
    }
  });

  test("state-store edit stays denied for coder, pm and contract-author and allowed for the four edit-* seats", () => {
    const stateFile = posix.join(STATE_ROOT, "jaiship", "state.db");
    for (const seat of ["coder", "pm", "contract-author"]) {
      const verdict = evaluatePath({ action: "edit", path: stateFile }, seat);
      expect(verdict.effect, `${seat} edit`).toBe("deny");
      expect(verdict.action, `${seat} edit`).toBe("edit");
      expect(verdict.resource, `${seat} edit`).toContain(".jaiship-state");
    }
    for (const seat of EDIT_ALLOW_SEATS) {
      const verdict = evaluatePath({ action: "edit", path: stateFile }, seat);
      expect(verdict.effect, `${seat} edit`).toBe("allow");
    }
  });

  test(".env and .env.* read inside the worktree stay ask and .env.example stays allowed", () => {
    for (const seat of ["coder", "pm", "contract-author"]) {
      for (const name of [".env", ".env.local"]) {
        const verdict = evaluatePath({ action: "read", path: posix.join(WORKTREE, name) }, seat);
        expect(verdict.effect, `${seat} ${name}`).toBe("ask");
      }
      const example = evaluatePath(
        { action: "read", path: posix.join(WORKTREE, ".env.example") },
        seat,
      );
      expect(example.effect, `${seat} .env.example`).toBe("allow");
    }
  });
});
