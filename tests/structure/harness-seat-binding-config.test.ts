/**
 * GH-422 F-2, F-7, DM-1, DM-2 (TC-SEATB-CONF-001, TC-SEATB-CONF-003).
 *
 * The committed harness configuration carries exactly one model per roster
 * agent, each the agent's own variable reference, with no literal, no legacy
 * name and no cross-agent reference, and nothing else changed. The names come
 * from the production derivation under the pinned working name, so the block,
 * the invariant and the resolver cannot disagree.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { resolveBrandIdentity } from "../../packages/core/src/branding/index";
import { DEFAULT_ENV_RECORD_NAME_PATTERN } from "../../packages/core/src/contracts/index";
import { envRecordNameForAgent } from "../../packages/core/src/provider/profile-env-record";
import { parseJsonc, validate } from "../../scripts/checks/harness-seat-binding";
import {
  expectedBindings,
  NAME_PREFIX,
  PINNED_WORKING_NAME,
  readProfiles,
  rosterOf,
} from "../fixtures/seat-binding/binding-set";

const ROOT = process.cwd();
const DELIVERED = ".opencode/opencode.jsonc";
const PRECHANGE = "tests/fixtures/seat-binding/opencode-prechange.jsonc";

const parse = (relative: string): Record<string, unknown> =>
  parseJsonc(readFileSync(join(ROOT, relative), "utf8")) as Record<string, unknown>;

const agentMap = (document: Record<string, unknown>): Record<string, Record<string, unknown>> => {
  const agents = document.agent;
  if (typeof agents !== "object" || agents === null || Array.isArray(agents)) {
    throw new Error("the document has no agent map");
  }
  return agents as Record<string, Record<string, unknown>>;
};

const roster = (): readonly string[] => {
  const profiles = readProfiles(ROOT);
  return rosterOf(profiles, checkoutAgents(ROOT));
};

const checkoutAgents = (root: string): readonly string[] => {
  const directory = join(root, ".opencode/agents");
  return [...new Bun.Glob("*.md").scanSync({ cwd: directory })]
    .map((entry) => entry.slice(0, -3))
    .sort();
};

const isModelLiteral = (value: string): boolean =>
  /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+(?:#[A-Za-z0-9._-]+)?$/.test(value);

describe("TC-SEATB-CONF-001 the committed block", () => {
  test("the agent key set equals the roster exactly", () => {
    const agents = agentMap(parse(DELIVERED));
    expect(Object.keys(agents).sort()).toEqual([...roster()].sort());
  });

  test("every roster agent's model is exactly its own derived reference", () => {
    const agents = agentMap(parse(DELIVERED));
    for (const agent of roster()) {
      expect(agents[agent]?.model).toBe(`{env:${envRecordNameForAgent(agent, NAME_PREFIX)}}`);
    }
  });

  test("zero model literals, zero legacy names and zero cross-agent references", () => {
    const agents = agentMap(parse(DELIVERED));
    for (const [agent, entry] of Object.entries(agents)) {
      const model = entry.model;
      expect(typeof model).toBe("string");
      if (typeof model !== "string") continue;
      expect(model).not.toMatch(/\{env:ADOS_/);
      expect(model).not.toMatch(/^\{env:OC_ADOS_AGENT_[A-Z0-9_]+_MODEL\}$/);
      expect(model).not.toBe("{env:OC_ADOS_MODEL_PROFILE}");
      expect(isModelLiteral(model)).toBe(false);
      expect(model).toBe(`{env:${envRecordNameForAgent(agent, NAME_PREFIX)}}`);
    }
  });

  test("nothing else in the document changed except the declared MCP token reference", () => {
    const delivered = parse(DELIVERED);
    const prechange = parse(PRECHANGE);
    for (const key of ["$schema", "default_agent", "tools"]) {
      expect(delivered[key]).toEqual(prechange[key]);
    }
    const mcpWithDeclaredToken = (mcp: unknown): unknown => {
      const copy = JSON.parse(JSON.stringify(mcp)) as Record<string, unknown>;
      const github = copy["github-mcp"];
      if (typeof github === "object" && github !== null && !Array.isArray(github)) {
        const environment = (github as Record<string, unknown>).environment;
        if (
          typeof environment === "object" &&
          environment !== null &&
          !Array.isArray(environment)
        ) {
          (environment as Record<string, unknown>).GITHUB_PERSONAL_ACCESS_TOKEN =
            "{env:GITHUB_TOKEN}";
        }
      }
      return copy;
    };
    expect(mcpWithDeclaredToken(delivered.mcp)).toEqual(mcpWithDeclaredToken(prechange.mcp));
    expect(delivered.mcp).toEqual(mcpWithDeclaredToken(prechange.mcp));
    const deliveredMcp = delivered.mcp as {
      readonly "github-mcp"?: { readonly environment?: Record<string, unknown> };
    };
    expect(deliveredMcp["github-mcp"]?.environment?.GITHUB_PERSONAL_ACCESS_TOKEN).toBe(
      "{env:GITHUB_TOKEN}",
    );
    const deliveredAgents = agentMap(delivered);
    const prechangeAgents = agentMap(prechange);
    for (const [agent, entry] of Object.entries(deliveredAgents)) {
      const { model, ...rest } = entry;
      expect(model).toBeDefined();
      if (agent === "pm") {
        // GH-481 moves the pm seat's policy into the definition, so the pm
        // entry no longer carries a V1 tools map; this is the one declared
        // exception to "nothing else changed".
        expect(rest).toEqual({});
        continue;
      }
      if (prechangeAgents[agent] === undefined) expect(rest).toEqual({});
      else expect(rest).toEqual(prechangeAgents[agent]);
    }
  });

  test("the pre-change fixture carries no model key, so the completeness arm is not vacuous", () => {
    const agents = agentMap(parse(PRECHANGE));
    for (const entry of Object.values(agents)) expect(entry.model).toBeUndefined();
  });

  test("the invariant is green on the delivered tree", () => {
    expect(validate(ROOT).findings).toEqual([]);
  });
});

describe("TC-SEATB-CONF-003 the derived name grammar", () => {
  const TOKENS: Readonly<Record<string, string>> = {
    "acceptance-author": "ACCEPTANCE_AUTHOR",
    bootstrapper: "BOOTSTRAPPER",
    ceo: "CEO",
    "ceo-assistant": "CEO_ASSISTANT",
    coder: "CODER",
    committer: "COMMITTER",
    "contract-author": "CONTRACT_AUTHOR",
    "decision-advisor": "DECISION_ADVISOR",
    "decision-critic": "DECISION_CRITIC",
    designer: "DESIGNER",
    "doc-syncer": "DOC_SYNCER",
    editor: "EDITOR",
    "external-researcher": "EXTERNAL_RESEARCHER",
    fixer: "FIXER",
    "image-generator": "IMAGE_GENERATOR",
    "image-reviewer": "IMAGE_REVIEWER",
    "meeting-organizer": "MEETING_ORGANIZER",
    pm: "PM",
    "pr-manager": "PR_MANAGER",
    "readiness-reviewer": "READINESS_REVIEWER",
    "review-feedback-applier": "REVIEW_FEEDBACK_APPLIER",
    reviewer: "REVIEWER",
    runner: "RUNNER",
    toolsmith: "TOOLSMITH",
  };

  test("the prefix is this repository's working name and no name doubles an underscore", () => {
    expect(NAME_PREFIX).toBe("JAISHIP_");
    const brand = resolveBrandIdentity({ workingName: PINNED_WORKING_NAME });
    expect(brand.ok).toBe(true);
    expect(brand.ok ? brand.value.environmentPrefix : undefined).toBe(NAME_PREFIX);
    for (const agent of roster()) {
      const name = envRecordNameForAgent(agent, NAME_PREFIX);
      expect(name).not.toContain("__");
      expect(name.startsWith("OC_JAISHIP_AGENT_")).toBe(true);
    }
  });

  test("the exact 24 token names, every hyphenated identity included", () => {
    expect([...roster()].sort()).toEqual(Object.keys(TOKENS).sort());
    for (const [agent, token] of Object.entries(TOKENS)) {
      expect(envRecordNameForAgent(agent, NAME_PREFIX)).toBe(`OC_JAISHIP_AGENT_${token}_MODEL`);
    }
  });

  test("every name passes the delivered record grammar and the 24 are distinct", () => {
    const pattern = new RegExp(`^(?:${DEFAULT_ENV_RECORD_NAME_PATTERN})$`);
    const names = roster().map((agent) => envRecordNameForAgent(agent, NAME_PREFIX));
    for (const name of names) expect(pattern.test(name), name).toBe(true);
    expect(new Set(names).size).toBe(24);
  });

  test("the names are agent-keyed, so both profiles and an override produce them", () => {
    const profiles = readProfiles(ROOT);
    const agents = checkoutAgents(ROOT);
    const delivery = expectedBindings(profiles, "delivery", agents);
    const paid = expectedBindings(profiles, "paid", agents);
    expect(delivery.map((entry) => entry.variable)).toEqual(paid.map((entry) => entry.variable));
  });

  test("the prefix follows the invoking binary, and only JAISHIP_ is committed", () => {
    const primary = resolveBrandIdentity({ workingName: "jaiship" });
    const alias = resolveBrandIdentity({ workingName: "delivery-os" });
    const override = resolveBrandIdentity({ workingName: "jaiship", override: "acme-cli" });
    expect(primary.ok && primary.value.environmentPrefix).toBe("JAISHIP_");
    expect(alias.ok && alias.value.environmentPrefix).toBe("DELIVERY_OS_");
    expect(override.ok && override.value.environmentPrefix).toBe("ACME_CLI_");
    const text = readFileSync(join(ROOT, DELIVERED), "utf8");
    expect(text).toContain("OC_JAISHIP_");
    expect(text).not.toContain("OC_DELIVERY_OS_");
    expect(text).not.toContain("OC_ACME_CLI_");
  });

  test("the configuration carries no working-name key and a mismatch is not prevented", () => {
    const config = parseYaml(readFileSync(join(ROOT, ".jaiship/config.yaml"), "utf8")) as Record<
      string,
      unknown
    >;
    expect(Object.keys(config).sort()).toEqual([
      "commandPolicy",
      "compaction",
      "lockClasses",
      "provider",
      "surfaceMap",
      "verify",
    ]);
    expect(JSON.stringify(config)).not.toMatch(/workingName|working-name|working_name/);
    // A different prefix finds no committed name; the pivot detects it (23 seats).
    const alias = resolveBrandIdentity({ workingName: "delivery-os" });
    const aliasPrefix = alias.ok ? alias.value.environmentPrefix : "";
    for (const agent of roster()) {
      expect(readFileSync(join(ROOT, DELIVERED), "utf8")).not.toContain(
        envRecordNameForAgent(agent, aliasPrefix),
      );
    }
    expect(roster().length - 1).toBe(23);
  });
});
