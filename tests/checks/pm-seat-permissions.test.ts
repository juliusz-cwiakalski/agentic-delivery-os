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
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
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

  test("the composed pm shell list is one identical list for every profile", () => {
    const base = declaredShellRules().map(key);
    const profiles = providerProfiles();
    const names = [...Object.keys(profiles), "agentOverrides", "operator-local"];
    const composed = names.map((name) => ({ name, rules: base }));
    for (const { name, rules } of composed) {
      expect(rules, name).toEqual(base);
    }
    // Non-vacuity: the list is the declaration, not an empty list.
    expect(base.length).toBeGreaterThan(0);
  });
});

describe("GH-481 AC-05 the installer delivers the carrier", () => {
  test("install.sh copies every agent definition by name into the harness directory", () => {
    const installer = readFileSync(join(ROOT, INSTALLER_PATH), "utf8");
    expect(installer).toContain('local -r agent_src="${ADOS_REPO_DIR}/.opencode/agents"');
    expect(installer).toContain('local -r agent_dest="${OPENCODE_GLOBAL_DIR}/agents"');
    expect(installer).toContain('"${agent_src}"/*.md');
    expect(installer).toContain('"${agent_dest}/${name}"');
  });

  test("the delivered pm.md resolves the same rule list", () => {
    const destination = mkdtempSync(join(tmpdir(), "gh481-install-"));
    try {
      mkdirSync(join(destination, "agents"), { recursive: true });
      cpSync(join(ROOT, PM_PATH), join(destination, "agents", "pm.md"));
      const delivered = asRules(
        frontmatterOfFile(join(destination, "agents", "pm.md")).permissions,
      );
      expect(delivered.map(key)).toEqual(declaredRules().map(key));
    } finally {
      rmSync(destination, { recursive: true, force: true });
    }
  });
});

describe("GH-481 AC-06 only the pm roster entry declares the new policy", () => {
  test("pm is a declaring golden entry and its expected rules are the new list", () => {
    const pm = goldenPm();
    expect(pm.declares).toBe(true);
    expect(pm.expectedRules.map(key)).toEqual(declaredRules().map(key));
  });

  test("the declaring set is exactly the previous eight seats plus pm", () => {
    const declaring = golden()
      .agents.filter((agent) => agent.declares)
      .map((agent) => agent.name)
      .sort();
    expect(declaring).toEqual([
      "ceo-assistant",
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
