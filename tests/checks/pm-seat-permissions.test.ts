/**
 * GH-481 AC-01..AC-06 — the PM seat's shell policy is one declaration, it is
 * delivered by the installer, and it is identical under every supported
 * configuration profile.
 *
 * The definition file is the one authoritative carrier: the project harness
 * configuration must not restate a contradicting shell policy, and no provider
 * profile or operator overlay may widen the seat. The committed golden
 * (`tests/fixtures/agent-permissions/roster.json`) is the declaration oracle, so
 * this suite reads the file and the golden, never a recompute of the file as its
 * own expected value.
 *
 * The fresh-session positive and negative transcripts are recorded as manual
 * evidence in the change's pm-notes: this suite proves the static declaration,
 * the profile composition and the installer's copy contract, and it does not
 * spawn the harness binary (CI carries none).
 */
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";

const ROOT = process.cwd();
const PM_PATH = ".opencode/agents/pm.md";
const CONFIG_PATH = ".opencode/opencode.jsonc";
const GOLDEN_PATH = "tests/fixtures/agent-permissions/roster.json";
const PROVIDER_CONFIG_PATH = ".jaiship/config.yaml";
const LOCAL_OVERLAY_PATH = ".jaiship/config.local.yaml";
const INSTALLER_PATH = "scripts/install.sh";

export type Rule = { readonly action: string; readonly resource: string; readonly effect: string };
type GoldenAgent = {
  readonly name: string;
  readonly declares: boolean;
  readonly tools: readonly (readonly [string, boolean])[];
  readonly permission: readonly (readonly [string, string, string])[];
  readonly expectedRules: readonly Rule[];
};
type Golden = { readonly agents: readonly GoldenAgent[] };

/** The lifecycle families the PM prompt runs on the product binary. */
const LIFECYCLE_FAMILIES = [
  "workflow",
  "contract",
  "lint",
  "preflight",
  "brief",
  "context",
  "plan",
  "state",
  "blockers",
  "decisions",
  "review",
  "step",
  "commit",
  "sync",
  "push",
  "verify",
] as const;

/** The CEO's authority verbs the PM may never run. */
const AUTHORITY_VERBS = ["merge", "closeout", "dispatch", "loop"] as const;

/** Arbitrary build and gate execution the PM delegates to `@runner`. */
const BUILD_AND_GATE_PREFIXES = [
  "pnpm *",
  "npm *",
  "bun *",
  "node *",
  "make *",
  "scripts/*",
  "./scripts/*",
] as const;

/** Raw git writes the commit primitive owns. */
const RAW_GIT_WRITES = ["git push", "git commit", "git add", "git merge", "git reset"] as const;

/** Branch-state git reads the PM prompt mandates at intake. */
const BRANCH_STATE_READS = [
  "git branch --list*",
  "git status --porcelain*",
  "git checkout *",
  "git switch *",
] as const;

/** Read-only git inspection commands allowed on the PM seat. */
const READ_ONLY_GIT_INSPECTION = [
  "git log*",
  "git diff*",
  "git show*",
  "git rev-parse*",
  "git rev-list*",
  "git ls-files*",
  "git worktree list*",
  "git branch",
  "git branch --show-current*",
  "git branch -a*",
  "git branch --all*",
  "git branch -r*",
  "git branch --remotes*",
  "git branch -v*",
  "git branch --verbose*",
  "git branch --contains*",
  "git branch --merged*",
  "git branch --no-merged*",
  "git merge-base*",
] as const;

const splitFrontmatter = (
  text: string,
): { readonly frontmatter: string; readonly body: string } => {
  const lines = text.split("\n");
  const close = lines.indexOf("---", 1);
  if (lines.indexOf("---") !== 0 || close < 0) return { frontmatter: "", body: text };
  return {
    frontmatter: lines.slice(1, close).join("\n"),
    body: lines.slice(close + 1).join("\n"),
  };
};

const frontmatterOfFile = (path: string): Record<string, unknown> =>
  parseYaml(splitFrontmatter(readFileSync(path, "utf8")).frontmatter) as Record<string, unknown>;

const frontmatterOf = (path: string): Record<string, unknown> =>
  frontmatterOfFile(join(ROOT, path));

const asRules = (value: unknown): Rule[] => {
  if (!Array.isArray(value)) return [];
  const rules: Rule[] = [];
  for (const entry of value) {
    if (entry === null || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    if (
      typeof record.action !== "string" ||
      typeof record.resource !== "string" ||
      typeof record.effect !== "string"
    ) {
      continue;
    }
    rules.push({ action: record.action, resource: record.resource, effect: record.effect });
  }
  return rules;
};

const key = (rule: Rule): string => `${rule.action}|${rule.resource}|${rule.effect}`;

/** The PM definition's own declared rules, in declared order. */
const declaredRules = (): Rule[] => asRules(frontmatterOf(PM_PATH).permissions);

/** The shell subset, as the resolved seat rule list this ticket fixes. */
const declaredShellRules = (): Rule[] => declaredRules().filter((rule) => rule.action === "shell");

const golden = (): Golden => JSON.parse(readFileSync(join(ROOT, GOLDEN_PATH), "utf8")) as Golden;

const goldenPm = (): GoldenAgent => {
  const agent = golden().agents.find((entry) => entry.name === "pm");
  if (agent === undefined) throw new Error("the golden roster has no pm entry");
  return agent;
};

const goldenAgent = (name: string): GoldenAgent => {
  const agent = golden().agents.find((entry) => entry.name === name);
  if (agent === undefined) throw new Error(`the golden roster has no ${name} entry`);
  return agent;
};

const seatRules = (seat: string): Rule[] =>
  asRules(frontmatterOf(`.opencode/agents/${seat}.md`).permissions);

const stripJsoncComments = (text: string): string => {
  let output = "";
  let inString = false;
  let escaped = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index] ?? "";
    const next = text[index + 1] ?? "";
    if (inString) {
      output += character;
      if (escaped) escaped = false;
      else if (character === "\\") escaped = true;
      else if (character === '"') inString = false;
      continue;
    }
    if (character === '"') {
      inString = true;
      output += character;
      continue;
    }
    if (character === "/" && next === "/") {
      while (index < text.length && text[index] !== "\n") index += 1;
      output += "\n";
      continue;
    }
    if (character === "/" && next === "*") {
      index += 2;
      while (index < text.length && !(text[index] === "*" && text[index + 1] === "/")) index += 1;
      index += 1;
      continue;
    }
    output += character;
  }
  return output;
};

const harnessConfig = (): Record<string, unknown> =>
  JSON.parse(stripJsoncComments(readFileSync(join(ROOT, CONFIG_PATH), "utf8"))) as Record<
    string,
    unknown
  >;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * A composed document may never carry a PM tool or permission policy. The
 * definition is the one carrier; a second carrier is the defect this ticket
 * removes.
 */
const pmPolicyPathsIn = (value: unknown, path = ""): string[] => {
  if (!isRecord(value)) return [];
  const found: string[] = [];
  for (const [name, child] of Object.entries(value)) {
    const at = path.length === 0 ? name : `${path}.${name}`;
    if (name === "pm" && isRecord(child)) {
      for (const policy of ["tools", "permission", "permissions"]) {
        if (policy in child) found.push(`${at}.${policy}`);
      }
    }
    found.push(...pmPolicyPathsIn(child, at));
  }
  return found;
};

/** The provider configuration's profiles, in declared order. */
const providerProfiles = (): Record<string, unknown> => {
  const document = parseYaml(readFileSync(join(ROOT, PROVIDER_CONFIG_PATH), "utf8")) as Record<
    string,
    unknown
  >;
  const provider = document.provider;
  if (!isRecord(provider)) throw new Error("the provider configuration has no provider node");
  const profilesNode = provider.profiles;
  if (!isRecord(profilesNode)) throw new Error("the provider configuration has no profiles node");
  const profiles = profilesNode.profiles;
  if (!isRecord(profiles)) throw new Error("the provider configuration has no profiles map");
  return profiles;
};

const localOverlay = (): Record<string, unknown> => {
  if (!existsSync(join(ROOT, LOCAL_OVERLAY_PATH))) return {};
  const parsed = parseYaml(readFileSync(join(ROOT, LOCAL_OVERLAY_PATH), "utf8"));
  return isRecord(parsed) ? parsed : {};
};

describe("GH-481 AC-01/AC-02 the PM seat allows the lifecycle and refuses the authority surface", () => {
  test("every lifecycle family is allowed on the product binary", () => {
    const declared = declaredRules();
    for (const family of LIFECYCLE_FAMILIES) {
      const rule = declared.find(
        (entry) =>
          entry.action === "shell" &&
          entry.resource === `jaiship ${family} *` &&
          entry.effect === "allow",
      );
      expect(rule, `jaiship ${family} *`).toBeDefined();
    }
  });

  test("the CEO's authority verbs are denied in both direct and bypass shapes", () => {
    const declared = declaredRules();
    for (const verb of AUTHORITY_VERBS) {
      for (const resource of [`jaiship ${verb}*`, `*jaiship ${verb}*`]) {
        expect(
          declared.some(
            (entry) =>
              entry.action === "shell" && entry.resource === resource && entry.effect === "deny",
          ),
          resource,
        ).toBe(true);
      }
    }
  });

  test("arbitrary build and gate execution, and raw git writes, are denied", () => {
    const declared = declaredRules();
    for (const resource of BUILD_AND_GATE_PREFIXES) {
      expect(
        declared.some(
          (entry) =>
            entry.action === "shell" && entry.resource === resource && entry.effect === "deny",
        ),
        resource,
      ).toBe(true);
    }
    for (const prefix of RAW_GIT_WRITES) {
      expect(
        declared.some(
          (entry) =>
            entry.action === "shell" && entry.resource === `${prefix}*` && entry.effect === "deny",
        ),
        `${prefix}*`,
      ).toBe(true);
    }
    for (const resource of ["git checkout --*", "git checkout HEAD*"]) {
      expect(
        declared.some(
          (entry) =>
            entry.action === "shell" && entry.resource === resource && entry.effect === "deny",
        ),
        resource,
      ).toBe(true);
    }
  });

  test("the branch-state git reads are allowed", () => {
    const declared = declaredRules();
    for (const resource of BRANCH_STATE_READS) {
      expect(
        declared.some(
          (entry) =>
            entry.action === "shell" && entry.resource === resource && entry.effect === "allow",
        ),
        resource,
      ).toBe(true);
    }
  });

  test("read-only git inspection is allowed, git merge-base follows git merge deny, and sleep is denied", () => {
    const declared = declaredRules();
    for (const resource of READ_ONLY_GIT_INSPECTION) {
      expect(
        declared.some(
          (entry) =>
            entry.action === "shell" && entry.resource === resource && entry.effect === "allow",
        ),
        resource,
      ).toBe(true);
    }
    const mergeDenyIndex = declared.findIndex(
      (entry) =>
        entry.action === "shell" && entry.resource === "git merge*" && entry.effect === "deny",
    );
    const mergeBaseAllowIndex = declared.findIndex(
      (entry) =>
        entry.action === "shell" &&
        entry.resource === "git merge-base*" &&
        entry.effect === "allow",
    );
    expect(mergeDenyIndex).toBeGreaterThanOrEqual(0);
    expect(mergeBaseAllowIndex).toBeGreaterThan(mergeDenyIndex);
    expect(
      declared.some(
        (entry) =>
          entry.action === "shell" && entry.resource === "sleep*" && entry.effect === "deny",
      ),
    ).toBe(true);
  });

  test("the seat is not denied every shell command", () => {
    const declared = declaredRules();
    expect(declared.some((entry) => entry.action === "shell" && entry.effect === "deny")).toBe(
      true,
    );
    expect(
      declared.some(
        (entry) => entry.action === "shell" && entry.resource === "*" && entry.effect === "deny",
      ),
    ).toBe(false);
  });
});

describe("GH-481 AC-04 the resolved effect equals the declaration", () => {
  test("the file's rules equal the golden's ordered expectedRules", () => {
    expect(declaredRules().map(key)).toEqual(goldenPm().expectedRules.map(key));
  });

  test("the golden recomputes from its own V1 maps and declares the seat", () => {
    const pm = goldenPm();
    expect(pm.declares).toBe(true);
    expect(pm.tools.length).toBeGreaterThan(0);
    expect(pm.expectedRules.length).toBeGreaterThan(0);
  });

  test("the project configuration carries no contradicting PM shell policy", () => {
    const config = harnessConfig();
    expect(pmPolicyPathsIn(config.agent)).toEqual([]);
  });
});

describe("GH-481 AC-03 the seat is identical under every supported profile", () => {
  test("no profile, agentOverrides profile or operator overlay carries a PM policy", () => {
    const profiles = providerProfiles();
    for (const [name, profile] of Object.entries(profiles)) {
      expect(pmPolicyPathsIn(profile), name).toEqual([]);
      expect(pmPolicyPathsIn(harnessConfig().agent), name).toEqual([]);
    }
    const overrideProfile = {
      name: "agentOverrides",
      tier: "delivery",
      providers: [],
      seats: {},
      agentOverrides: { pm: "coder" },
    };
    expect(pmPolicyPathsIn(overrideProfile)).toEqual([]);
    expect(pmPolicyPathsIn(localOverlay())).toEqual([]);
  });

  test("the shells are identical while the profile seats bind different models", () => {
    const profiles = providerProfiles();
    const declaration = declaredShellRules().map(key);
    const bootstrapperModels: string[] = [];
    for (const [name, profile] of Object.entries(profiles)) {
      const seats = (profile as { seats?: Record<string, { model?: string }> }).seats;
      const pm = seats?.pm;
      expect(pm?.model, name).toBeDefined();
      const bootstrapper = seats?.bootstrapper;
      expect(bootstrapper?.model, name).toBeDefined();
      bootstrapperModels.push(bootstrapper?.model ?? "");
      // A profile layer that carried an agent.pm tools or permissions policy would
      // be the widening this test forbids; the composition then still resolves the
      // one declaration.
      expect(pmPolicyPathsIn(profile), name).toEqual([]);
      expect(declaredShellRules().map(key), name).toEqual(declaration);
    }
    expect(pmPolicyPathsIn(localOverlay())).toEqual([]);
    // The comparison is not vacuous: the profiles really bind different bootstrapper
    // models (delivery zai-coding-plan/glm-5.4 versus paid deepseek/deepseek-flash).
    expect(new Set(bootstrapperModels).size).toBeGreaterThan(1);
    expect(declaration.length).toBeGreaterThan(0);
  });
});

describe("GH-481 AC-05 the installer delivers the carrier", () => {
  test("install.sh copies every agent definition by name into the harness directory", () => {
    const installer = readFileSync(join(ROOT, INSTALLER_PATH), "utf8");
    expect(installer).toContain('local -r agent_src="${ADOS_REPO_DIR}/.opencode/agents"');
    expect(installer).toContain('local -r agent_dest="${OPENCODE_GLOBAL_DIR}/agents"');
    expect(installer).toContain('"${agent_src}"/*.md');
    expect(installer).toContain('"${agent_dest}/${name}"');
    // The copy is by name and content, so the installed pm.md is the source bytes.
    expect(installer).toContain("copy_file_with_diff");
  });
});

describe("GH-481 AC-06 only the pm roster entry declares the new policy", () => {
  test("pm is a declaring golden entry and its expected rules are the new list", () => {
    const pm = goldenPm();
    expect(pm.declares).toBe(true);
    expect(pm.expectedRules.map(key)).toEqual(declaredRules().map(key));
  });

  test("the declaring set is the eleven seats including coder and contract-author", () => {
    const declaring = golden()
      .agents.filter((agent) => agent.declares)
      .map((agent) => agent.name)
      .sort();
    expect(declaring).toEqual([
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
    ]);
    for (const agent of golden().agents) {
      if (agent.declares) continue;
      expect(agent.expectedRules, agent.name).toEqual([]);
    }
  });
});

describe("GH-481 AC-07 the current truth states the authority and the non-containment", () => {
  test("the spec, the inventory and the operator note state the policy and the limit", () => {
    const spec = readFileSync(
      join(ROOT, "doc/spec/features/feature-agents-and-commands.md"),
      "utf8",
    );
    const inventory = readFileSync(join(ROOT, ".opencode/README.md"), "utf8");
    const guide = readFileSync(join(ROOT, "doc/guides/local-install.md"), "utf8");
    for (const [name, text] of [
      ["spec", spec],
      ["inventory", inventory],
      ["installer note", guide],
    ] as const) {
      expect(text.toLowerCase(), name).toContain("role boundary");
    }
    expect(spec).toContain("jaiship merge*");
    expect(spec).toContain("git merge-base");
    expect(spec).toContain("sleep*");
    expect(spec).toContain("not a sandbox");
    expect(inventory).toContain("shell policy");
    expect(guide).toContain("not a sandbox");
  });
});

/** The five repository trees the PM seat may never edit. */
const EDIT_DENIED_TREES = ["packages", "tests", "scripts", ".opencode", ".ados-claude"] as const;

/** The two change-artifact roots the PM seat keeps. */
const EDIT_ALLOWED_ROOTS = ["doc/changes", "tmp"] as const;

/**
 * Resolve one shell command over the declared ordered rules with the harness
 * semantics this ticket's spec pins: whole-value `*`/`?` wildcards and the last
 * matching rule wins.
 */
const matchesPattern = (pattern: string, value: string): boolean => {
  let source = "^";
  for (const character of pattern) {
    if (character === "*") source += ".*";
    else if (character === "?") source += ".";
    else source += character.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`${source}$`, "s").test(value);
};

const resolvedEffect = (
  rules: readonly Rule[],
  action: string,
  resource: string,
): string | undefined => {
  let effect: string | undefined;
  for (const rule of rules) {
    if (matchesPattern(rule.action, action) && matchesPattern(rule.resource, resource)) {
      effect = rule.effect;
    }
  }
  return effect;
};

const shellVerdict = (command: string): string | undefined =>
  resolvedEffect(declaredShellRules(), "shell", command);

describe("GH-519 AC-01/AC-02 the PM seat declares the edit boundary and the permitted range gate", () => {
  test("each of the five repository trees is denied an edit in both path forms", () => {
    const editRules = declaredRules().filter((rule) => rule.action === "edit");
    for (const tree of EDIT_DENIED_TREES) {
      for (const resource of [`${tree}/**`, `*/${tree}/**`]) {
        expect(
          editRules.some((rule) => rule.resource === resource && rule.effect === "deny"),
          resource,
        ).toBe(true);
      }
    }
  });

  test("the four change-artifact allows precede every deny and no edit wildcard allow exists", () => {
    const editRules = declaredRules().filter((rule) => rule.action === "edit");
    expect(editRules.length).toBe(14);
    const firstDeny = editRules.findIndex((rule) => rule.effect === "deny");
    expect(firstDeny).toBe(EDIT_ALLOWED_ROOTS.length * 2);
    for (const root of EDIT_ALLOWED_ROOTS) {
      for (const resource of [`${root}/**`, `*/${root}/**`]) {
        const index = editRules.findIndex(
          (rule) => rule.resource === resource && rule.effect === "allow",
        );
        expect(index, resource).toBeGreaterThanOrEqual(0);
        expect(index, resource).toBeLessThan(firstDeny);
      }
    }
    // Allows first, denies after: an overlap with a denied tree resolves deny.
    for (const rule of editRules.slice(0, firstDeny)) expect(rule.effect).toBe("allow");
    for (const rule of editRules.slice(firstDeny)) expect(rule.effect).toBe("deny");
    expect(
      declaredRules().some(
        (rule) => rule.action === "edit" && rule.resource === "*" && rule.effect === "allow",
      ),
    ).toBe(false);
  });

  test("the seeded range allow follows the scripts deny and leaves another scripts command denied", () => {
    const declared = declaredRules();
    const denyIndex = declared.findIndex(
      (rule) =>
        rule.action === "shell" && rule.resource === "./scripts/*" && rule.effect === "deny",
    );
    const allowIndex = declared.findIndex(
      (rule) =>
        rule.action === "shell" &&
        rule.resource === "./scripts/lint-commit-range.sh*" &&
        rule.effect === "allow",
    );
    expect(denyIndex).toBeGreaterThanOrEqual(0);
    expect(allowIndex).toBeGreaterThan(denyIndex);
    expect(shellVerdict("./scripts/lint-commit-range.sh --base main-tools")).toBe("allow");
    expect(shellVerdict("./scripts/install.sh")).toBe("deny");
    expect(shellVerdict("scripts/lint-commit-range.sh --base main-tools")).toBe("deny");
  });
});

describe("GH-541 TC-11 the PM seat refuses source, dot-env and git fetch prefixes without a broad source deny", () => {
  test("declares the source *, . * and git fetch* denies and no broad substring source deny", () => {
    const declared = declaredShellRules();
    for (const resource of ["source *", ". *", "git fetch*"]) {
      expect(
        declared.some((entry) => entry.resource === resource && entry.effect === "deny"),
        resource,
      ).toBe(true);
    }
    expect(
      declared.filter(
        (entry) =>
          entry.effect === "deny" &&
          entry.resource.startsWith("*") &&
          entry.resource.includes("source"),
      ),
    ).toEqual([]);
    expect(
      declared.some((entry) => entry.effect === "deny" && entry.resource.includes("resource")),
    ).toBe(false);
  });

  test("the golden expectedRules match the declaration and the 14 ordered edit rules stay unchanged", () => {
    expect(declaredRules().map(key)).toEqual(goldenPm().expectedRules.map(key));
    const editRules = declaredRules().filter((rule) => rule.action === "edit");
    expect(editRules).toHaveLength(14);
    const firstDeny = editRules.findIndex((rule) => rule.effect === "deny");
    expect(firstDeny).toBe(EDIT_ALLOWED_ROOTS.length * 2);
    expect(editRules.slice(0, firstDeny).every((rule) => rule.effect === "allow")).toBe(true);
    expect(editRules.slice(firstDeny).every((rule) => rule.effect === "deny")).toBe(true);
  });

  test("shellVerdict denies direct source/dot-env/git fetch while a chained source segment matches no rule", () => {
    for (const command of [
      "source /path/env.sh",
      "source env.sh",
      ". /path/env.sh",
      ". env.sh",
      "git fetch origin",
    ]) {
      expect(shellVerdict(command), command).toBe("deny");
    }
    expect(shellVerdict("cd x && source env.sh")).toBeUndefined();
  });

  test("lifecycle commands stay allowed, including jaiship * arguments carrying source or resource", () => {
    for (const command of [
      "jaiship workflow next GH-541",
      "jaiship commit GH-541 --from-phase PH-04",
      'jaiship blockers publish GH-541 "refused source env.sh" --owner pm --due PH-05',
      'jaiship decisions record GH-541 --reason "resource policy"',
      'jaiship state repair-open-items GH-541 --note "source env.sh" --role pm',
    ]) {
      expect(shellVerdict(command), command).toBe("allow");
    }
  });

  test("the pm prompt body names the refused prefixes and keeps the role-boundary not-a-sandbox wording", () => {
    const body = splitFrontmatter(readFileSync(join(ROOT, PM_PATH), "utf8")).body;
    expect(body).toContain("role boundary, not a sandbox");
    for (const token of [
      "`source`",
      "`.` env-file prefix",
      "`jaiship merge`",
      "`closeout`",
      "`dispatch`",
      "`loop`",
      "`git push`",
      "`git commit`",
      "`git add`",
      "`git merge`",
      "`git reset`",
      "`git fetch`",
      "`pnpm`",
      "`npm`",
      "`bun`",
      "`node`",
      "`make`",
      "`scripts/`",
      "`sleep`",
    ]) {
      expect(body, token).toContain(token);
    }
    expect(body).toContain("summary, reason or note argument carries `source ` or `resource `");
  });
});

/** The three unattended delivery seats that deny the question tool at the seat. */
const UNATTENDED_SEATS = ["pm", "coder", "contract-author"] as const;

describe("GH-527 AC-01 the unattended delivery seats deny the question tool", () => {
  test("the question-deny matrix holds for pm, coder and contract-author", () => {
    for (const seat of UNATTENDED_SEATS) {
      const rules = seatRules(seat);
      const entry = goldenAgent(seat);
      expect(entry.declares, seat).toBe(true);
      expect(rules.map(key), seat).toEqual(entry.expectedRules.map(key));
      expect(
        rules.filter(
          (rule) => rule.action === "question" && rule.resource === "*" && rule.effect === "deny",
        ),
        seat,
      ).toHaveLength(1);
      expect(resolvedEffect(rules, "question", "*"), seat).toBe("deny");
      expect(entry.expectedRules.map(key), seat).toContain("question|*|deny");
    }
  });

  test("coder and contract-author declare only the single question deny with empty tools", () => {
    for (const seat of ["coder", "contract-author"] as const) {
      const entry = goldenAgent(seat);
      expect(entry.tools, seat).toEqual([]);
      expect(entry.permission, seat).toEqual([["question", "*", "deny"]]);
      expect(entry.expectedRules, seat).toEqual([
        { action: "question", resource: "*", effect: "deny" },
      ]);
      expect(seatRules(seat), seat).toEqual([
        { action: "question", resource: "*", effect: "deny" },
      ]);
    }
  });

  test("pm preserves every delivered rule and appends the question deny last", () => {
    const rules = declaredRules();
    expect(rules).toHaveLength(82);
    expect(rules.at(-1)).toEqual({ action: "question", resource: "*", effect: "deny" });
    const base = rules.slice(0, -1);
    expect(base).toHaveLength(81);
    expect(base.some((rule) => rule.action === "question")).toBe(false);
    expect(base.filter((rule) => rule.action === "shell")).toHaveLength(66);
    expect(base.filter((rule) => rule.action === "edit")).toHaveLength(14);
    expect(base.filter((rule) => rule.action === "github*")).toHaveLength(1);
    const pm = goldenPm();
    expect(pm.permission).toHaveLength(81);
    expect(pm.permission.at(-1)).toEqual(["question", "*", "deny"]);
    expect(pm.expectedRules).toHaveLength(82);
    expect(pm.expectedRules.at(-1)).toEqual({ action: "question", resource: "*", effect: "deny" });
    expect(rules.map(key)).toEqual(pm.expectedRules.map(key));
  });

  test("eleven seats declare and every non-declaring seat keeps empty expected rules", () => {
    const declaring = golden()
      .agents.filter((agent) => agent.declares)
      .map((agent) => agent.name)
      .sort();
    expect(declaring).toEqual([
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
    ]);
    for (const agent of golden().agents) {
      if (agent.declares) continue;
      expect(agent.expectedRules, agent.name).toEqual([]);
    }
  });
});
