/**
 * GH-422 F-7, DEC-9, DEC-17 (TC-SEATB-INV-001, TC-SEATB-INV-002).
 *
 * The invariant is green on the delivered tree and red by name on each planted
 * drift, on a second discovered configuration, and on an agent definition no
 * profile binds; a vacuous tree fails instead of passing. The roster is the same
 * three-source computation the binding set uses, so the gate and the admission
 * check cannot disagree about which agents exist.
 */
import { describe, expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { seatBindingRoster } from "../../packages/core/src/provider/seat-binding";
import { parseProfileConfiguration } from "../../packages/core/src/provider/validate";
import {
  checkoutAgentIdentities,
  DISCOVERED_CONFIGURATIONS,
  PRIMARY_CONFIGURATION,
  validate,
} from "../../scripts/checks/harness-seat-binding";

const ROOT = process.cwd();
const TMP = join(ROOT, "tmp/tmpdir");

const profilesOf = (root: string) => {
  const parsed = parseProfileConfiguration(
    parseYaml(readFileSync(join(root, ".jaiship/config.yaml"), "utf8")),
  );
  if (!parsed.ok) throw new Error("profile configuration does not parse");
  return parsed.config;
};

const withTree = (mutate: (root: string) => void): string => {
  const directory = mkdtempSync(join(TMP, "seat-binding-invariant-"));
  mkdirSync(join(directory, ".opencode/agents"), { recursive: true });
  mkdirSync(join(directory, ".jaiship"), { recursive: true });
  cpSync(join(ROOT, ".opencode/opencode.jsonc"), join(directory, ".opencode/opencode.jsonc"));
  cpSync(join(ROOT, ".opencode/agents"), join(directory, ".opencode/agents"), { recursive: true });
  cpSync(join(ROOT, ".jaiship/config.yaml"), join(directory, ".jaiship/config.yaml"));
  mutate(directory);
  return directory;
};

const editConfig = (root: string, edit: (text: string) => string): void => {
  const path = join(root, ".opencode/opencode.jsonc");
  writeFileSync(path, edit(readFileSync(path, "utf8")));
};

const addSeat = (root: string, agent: string): void => {
  const path = join(root, ".jaiship/config.yaml");
  const text = readFileSync(path, "utf8");
  const replacement = `        seats:\n          ${agent}: { model: deepseek/deepseek-flash, pacingClass: judgment, capability: text-only }\n`;
  // EVERY profile binds the agent: the invariant reports an omission per
  // profile, so the arm must leave none (review F-14).
  writeFileSync(path, text.replaceAll("        seats:\n", replacement));
};

const addAgentFile = (root: string, agent: string): void => {
  writeFileSync(
    join(root, ".opencode/agents", `${agent}.md`),
    `---\ndescription: ${agent}\nmode: all\n---\n\n${agent}\n`,
  );
};

const run = (mutate: (root: string) => void) => {
  const directory = withTree(mutate);
  try {
    return validate(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
};

describe("TC-SEATB-INV-001 the invariant is green on the delivered tree", () => {
  test("zero findings over 24 roster agents and at least one discovered configuration", () => {
    const report = validate(ROOT);
    expect(report.findings).toEqual([]);
    expect(report.roster.length).toBe(24);
    expect(report.configurations.length).toBeGreaterThanOrEqual(1);
  });

  test("an absent or empty definitions directory is nothing-examined", () => {
    const report = run((root) => {
      rmSync(join(root, ".opencode/agents"), { recursive: true, force: true });
      mkdirSync(join(root, ".opencode/agents"), { recursive: true });
    });
    expect(report.findings).toContainEqual({
      agent: "*",
      mismatch: "nothing-examined",
      file: ".opencode/agents/",
      detail:
        "the definitions directory .opencode/agents is absent or empty, so no checkout definition was examined",
    });
  });

  test("a model literal fails by agent, class and file", () => {
    const report = run((root) =>
      editConfig(root, (text) =>
        text.replace('"{env:OC_JAISHIP_AGENT_PM_MODEL}"', '"zai-coding-plan/glm-5.3-flash"'),
      ),
    );
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]).toMatchObject({
      agent: "pm",
      mismatch: "model-literal",
      file: PRIMARY_CONFIGURATION,
    });
  });

  test("the legacy family fails in BOTH delivered forms", () => {
    const inGrammar = run((root) =>
      editConfig(root, (text) =>
        text.replace('"{env:OC_JAISHIP_AGENT_CODER_MODEL}"', '"{env:OC_ADOS_AGENT_CODER_MODEL}"'),
      ),
    );
    expect(inGrammar.findings[0]).toMatchObject({
      agent: "coder",
      mismatch: "legacy-variable-name",
    });

    const bare = run((root) =>
      editConfig(root, (text) =>
        text.replace('"{env:OC_JAISHIP_AGENT_PM_MODEL}"', '"{env:ADOS_AGENT_PM_MODEL}"'),
      ),
    );
    expect(bare.findings[0]).toMatchObject({
      agent: "pm",
      mismatch: "legacy-variable-name",
    });
  });

  test("a missing roster entry and a mistyped name fail by name", () => {
    const missing = run((root) =>
      editConfig(root, (text) =>
        text.replace('    "runner": { "model": "{env:OC_JAISHIP_AGENT_RUNNER_MODEL}" },\n', ""),
      ),
    );
    expect(missing.findings).toContainEqual(
      expect.objectContaining({ agent: "runner", mismatch: "missing-binding-entry" }),
    );

    const mistyped = run((root) =>
      editConfig(root, (text) =>
        text.replace(
          '"{env:OC_JAISHIP_AGENT_CONTRACT_AUTHOR_MODEL}"',
          '"{env:OC_JAISHIP_AGENT_CONTRACT_AUTOR_MODEL}"',
        ),
      ),
    );
    expect(mistyped.findings).toContainEqual(
      expect.objectContaining({ agent: "contract-author", mismatch: "mistyped-variable-name" }),
    );
  });

  test("a vacuous tree fails instead of passing", () => {
    const directory = mkdtempSync(join(TMP, "seat-binding-vacuous-"));
    try {
      const report = validate(directory);
      expect(report.findings).toContainEqual(
        expect.objectContaining({ mismatch: "nothing-examined" }),
      );
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe("TC-SEATB-INV-002 the discovered set, the second configuration and the omitted agent", () => {
  test("the declared set excludes the copilot template and includes the primary document", () => {
    expect(DISCOVERED_CONFIGURATIONS).toContain(PRIMARY_CONFIGURATION);
    expect(DISCOVERED_CONFIGURATIONS.some((entry) => entry.includes("opencode.json"))).toBe(true);
    expect(DISCOVERED_CONFIGURATIONS).not.toContain(".opencode/opencode-github-copilot.jsonc");
    expect(validate(ROOT).findings).toEqual([]);
  });

  test("a second discovered configuration binding a roster agent fails, naming file and agent", () => {
    const report = run((root) =>
      writeFileSync(
        join(root, ".opencode/opencode.json"),
        `${JSON.stringify({ agent: { coder: { model: "zai-coding-plan/glm-5.3" } } }, null, 2)}\n`,
      ),
    );
    expect(report.findings).toContainEqual(
      expect.objectContaining({
        agent: "coder",
        mismatch: "model-literal",
        file: ".opencode/opencode.json",
      }),
    );
  });

  test("a 26th agent with a seat is missing its entry until bound, then green", () => {
    const report = run((root) => {
      addAgentFile(root, "architect");
      addSeat(root, "architect");
    });
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]).toMatchObject({
      agent: "architect",
      mismatch: "missing-binding-entry",
    });

    const bound = run((root) => {
      addAgentFile(root, "architect");
      addSeat(root, "architect");
      editConfig(root, (text) =>
        text.replace(
          '    "bootstrapper":',
          '    "architect": { "model": "{env:OC_JAISHIP_AGENT_ARCHITECT_MODEL}" },\n    "bootstrapper":',
        ),
      );
    });
    expect(bound.findings).toEqual([]);
  });

  test("a 26th agent with no seat is reported as omitted, and green once removed", () => {
    const report = run((root) => addAgentFile(root, "architect"));
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]).toMatchObject({ agent: "architect", mismatch: "omitted-agent" });
    expect(validate(ROOT).findings).toEqual([]);
  });

  test("an agent omitted by ONE profile is reported, naming that profile", () => {
    const report = run((root) => {
      const path = join(root, ".jaiship/config.yaml");
      const text = readFileSync(path, "utf8");
      // Only the delivery profile's editor seat goes: the checkout still
      // declares `editor` and `paid` still binds it, so the agent stays in the
      // roster and the omission is the delivery profile's alone (review F-14).
      const removed = text.replace(
        "          editor: { model: zai-coding-plan/glm-5.3-flash, pacingClass: execution, capability: text-only }\n",
        "",
      );
      expect(removed).not.toBe(text);
      writeFileSync(path, removed);
    });
    const omission = report.findings.find((finding) => finding.mismatch === "omitted-agent");
    expect(omission).toMatchObject({ agent: "editor" });
    expect(omission?.detail).toContain("delivery");
    expect(omission?.detail).not.toContain("paid");
  });

  test("the check's roster equals the binding set's three-source roster", () => {
    const profiles = profilesOf(ROOT);
    const expected = seatBindingRoster({
      profiles,
      checkoutAgents: checkoutAgentIdentities(ROOT),
    });
    expect(validate(ROOT).roster).toEqual(expected);
  });
});
