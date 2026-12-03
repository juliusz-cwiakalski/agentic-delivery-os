/**
 * GH-422 F-2, F-7, DEC-9, DEC-17 (AC-F2-1, AC-F7-1) — the committed seat-binding
 * block's repository invariant.
 *
 * Static and offline: it reads the committed configuration, the declared
 * discovered configurations and the checkout's agent definitions, computes the
 * three-source roster and the derived agent-keyed names under a DECLARED working
 * name, and asserts the committed block is exactly that. It resolves no brand at
 * check time (no invoking binary, no shell-read override, no configuration key),
 * executes nothing, calls no harness and reads no network. The copilot template
 * is outside the declared set by design (NG-11).
 *
 * Finding classes: `model-literal`, `legacy-variable-name`, `missing-binding-entry`,
 * `mistyped-variable-name`, `second-configuration-binding`, `omitted-agent`,
 * `nothing-examined`. Every finding names the agent, the class and the file.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { resolveBrandIdentity } from "../../packages/core/src/branding/index";
import {
  type ProviderProfileConfiguration,
  type SeatBindingSet,
} from "../../packages/core/src/contracts/index";
import { envRecordNameForAgent } from "../../packages/core/src/provider/profile-env-record";
import {
  bindingSeatName,
  resolveSeatBindingSet,
  seatBindingRoster,
} from "../../packages/core/src/provider/seat-binding";
import { parseProfileConfiguration } from "../../packages/core/src/provider/validate";

/** The DECLARED working name this repository's block pins (A-6, ruling R17). */
export const PINNED_WORKING_NAME = "jaiship";

/** The DECLARED discovered configurations (never a glob; NG-11, RSK-6). */
export const DISCOVERED_CONFIGURATIONS = [
  ".opencode/opencode.jsonc",
  ".opencode/opencode.json",
] as const;

/** The carrier the block is committed to (ALT-7). */
export const PRIMARY_CONFIGURATION = DISCOVERED_CONFIGURATIONS[0];

export type SeatBindingMismatch =
  | "model-literal"
  | "legacy-variable-name"
  | "missing-binding-entry"
  | "mistyped-variable-name"
  | "second-configuration-binding"
  | "omitted-agent"
  | "nothing-examined";

export type SeatBindingFinding = {
  readonly agent: string;
  readonly mismatch: SeatBindingMismatch;
  readonly file: string;
  readonly detail: string;
};

export type SeatBindingReport = {
  readonly findings: readonly SeatBindingFinding[];
  readonly roster: readonly string[];
  readonly configurations: readonly string[];
  readonly set: SeatBindingSet;
};

/** Strip JSONC comments without touching a `//` inside a string literal. */
export const stripJsoncComments = (text: string): string => {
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

/** Parse one JSONC document to an unknown value. */
export const parseJsonc = (text: string): unknown => JSON.parse(stripJsoncComments(text));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A model value that is a `provider/model[#variant]` literal rather than a reference. */
const isModelLiteral = (value: string): boolean =>
  /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+(?:#[A-Za-z0-9._-]+)?$/.test(value);

/** The legacy seat family, both delivered forms (DEC-18). */
const LEGACY_IN_GRAMMAR = /^\{env:OC_ADOS_AGENT_[A-Z0-9_]+_MODEL\}$/;
const LEGACY_PROFILE = "{env:OC_ADOS_MODEL_PROFILE}";
const isLegacyName = (value: string): boolean =>
  LEGACY_IN_GRAMMAR.test(value) || value === LEGACY_PROFILE || value.startsWith("{env:ADOS_");

/** The agent map of a parsed harness configuration document. */
const agentMapOf = (document: unknown): Record<string, unknown> | undefined => {
  if (!isRecord(document) || !isRecord(document.agent)) return undefined;
  return document.agent;
};

/** The model value declared for one agent, if any. */
const modelOf = (agent: unknown): string | undefined => {
  if (!isRecord(agent) || typeof agent.model !== "string") return undefined;
  return agent.model;
};

/** Read the committed profile configuration (`provider.profiles`). */
const readProfiles = (root: string): ProviderProfileConfiguration => {
  const path = join(root, ".jaiship/config.yaml");
  if (!existsSync(path)) return { tiers: {}, profiles: {} };
  const parsed = parseProfileConfiguration(parseYaml(readFileSync(path, "utf8")));
  return parsed.ok ? parsed.config : { tiers: {}, profiles: {} };
};

/** The checkout agent identities under `.opencode/agents/`. */
export const checkoutAgentIdentities = (root: string): readonly string[] => {
  const directory = join(root, ".opencode/agents");
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((entry) => entry.endsWith(".md"))
    .map((entry) => entry.slice(0, -3))
    .sort();
};

/** Validate one tree and return every finding with the roster and configuration count. */
export const validate = (
  root: string,
  workingName: string = PINNED_WORKING_NAME,
): SeatBindingReport => {
  const resolved = resolveBrandIdentity({ workingName });
  if (!resolved.ok) {
    return {
      findings: [
        {
          agent: "*",
          mismatch: "nothing-examined",
          file: ".",
          detail: `the declared working name ${workingName} is not a valid identity`,
        },
      ],
      roster: [],
      configurations: [],
      set: { profile: "", entries: [] },
    };
  }
  const namePrefix = resolved.value.environmentPrefix;
  const profiles = readProfiles(root);
  const checkoutAgents = checkoutAgentIdentities(root);
  const roster = seatBindingRoster({ profiles, checkoutAgents });
  const profileName = Object.keys(profiles.profiles)[0] ?? "";
  const set = resolveSeatBindingSet({ profiles, profileName, checkoutAgents, namePrefix });
  const configurations = DISCOVERED_CONFIGURATIONS.filter((relative) =>
    existsSync(join(root, relative)),
  );
  const findings: SeatBindingFinding[] = [];

  // An absent or empty definitions directory is a finding: the roster would
  // otherwise be the configuration's seats alone and the checkout's own
  // definitions would go unexamined.
  if (checkoutAgents.length === 0) {
    findings.push({
      agent: "*",
      mismatch: "nothing-examined",
      file: ".opencode/agents/",
      detail:
        "the definitions directory .opencode/agents is absent or empty, so no checkout definition was examined",
    });
    return { findings, roster, configurations, set };
  }

  if (configurations.length === 0) {
    findings.push({
      agent: "*",
      mismatch: "nothing-examined",
      file: ".opencode/",
      detail: "no declared harness configuration exists, so nothing was examined",
    });
    return { findings, roster, configurations, set };
  }

  const documents = new Map<string, Record<string, unknown> | undefined>();
  for (const relative of configurations) {
    try {
      documents.set(relative, agentMapOf(parseJsonc(readFileSync(join(root, relative), "utf8"))));
    } catch {
      findings.push({
        agent: "*",
        mismatch: "nothing-examined",
        file: relative,
        detail: "the discovered configuration is not parseable JSONC",
      });
    }
  }

  const primary = documents.get(PRIMARY_CONFIGURATION);
  const profileNames = Object.keys(profiles.profiles).sort();

  // EVERY profile must bind every roster agent (review F-14): one profile that
  // omits a seat leaves that agent to the harness default, which is exactly the
  // defect class this invariant exists for, so the omission is reported whether
  // it is the first profile or the last.
  const omitting = new Map<string, string[]>();
  for (const profileName of profileNames) {
    const profile = profiles.profiles[profileName];
    if (profile === undefined) continue;
    for (const agent of roster) {
      if (bindingSeatName(profile, agent) !== undefined) continue;
      omitting.set(agent, [...(omitting.get(agent) ?? []), profileName]);
    }
  }

  for (const agent of roster) {
    const omittingProfiles = omitting.get(agent);
    if (omittingProfiles === undefined) continue;
    findings.push({
      agent,
      mismatch: "omitted-agent",
      file: PRIMARY_CONFIGURATION,
      detail:
        profileNames.length === 0
          ? `the checkout declares ${agent} and no profile declares a seat for it`
          : `the checkout declares ${agent} and no seat is bound for it in ${omittingProfiles.join(", ")}`,
    });
  }
  if (profileNames.length === 0) return { findings, roster, configurations, set };

  for (const agent of roster) {
    if (omitting.has(agent)) continue;
    const value = primary === undefined ? undefined : modelOf(primary[agent]);
    if (value === undefined) {
      findings.push({
        agent,
        mismatch: "missing-binding-entry",
        file: PRIMARY_CONFIGURATION,
        detail: `the committed block has no model entry for ${agent}`,
      });
      continue;
    }
    if (isLegacyName(value)) {
      findings.push({
        agent,
        mismatch: "legacy-variable-name",
        file: PRIMARY_CONFIGURATION,
        detail: `${agent} names the legacy seat family ${value}`,
      });
      continue;
    }
    if (isModelLiteral(value)) {
      findings.push({
        agent,
        mismatch: "model-literal",
        file: PRIMARY_CONFIGURATION,
        detail: `${agent} carries the literal ${value}`,
      });
      continue;
    }
    const expected = `{env:${envRecordNameForAgent(agent, namePrefix)}}`;
    if (value !== expected) {
      findings.push({
        agent,
        mismatch: "mistyped-variable-name",
        file: PRIMARY_CONFIGURATION,
        detail: `${agent} names ${value}, expected ${expected}`,
      });
    }
  }

  for (const relative of configurations) {
    if (relative === PRIMARY_CONFIGURATION) continue;
    const agents = documents.get(relative);
    if (agents === undefined) continue;
    for (const agent of roster) {
      const value = modelOf(agents[agent]);
      if (value === undefined) continue;
      findings.push({
        agent,
        mismatch: isModelLiteral(value) ? "model-literal" : "second-configuration-binding",
        file: relative,
        detail: `the second discovered configuration binds ${agent} to ${value}`,
      });
    }
  }

  return { findings, roster, configurations, set };
};

if (import.meta.main) {
  const report = validate(process.cwd());
  if (report.findings.length > 0) {
    for (const finding of report.findings) {
      console.error(
        `FAIL harness-seat-binding: agent=${finding.agent} class=${finding.mismatch} file=${finding.file}: ${finding.detail}`,
      );
    }
    process.exit(1);
  }
  console.log(
    `OK harness-seat-binding: 0 findings over ${report.roster.length} roster agents, ${report.configurations.length} discovered configurations`,
  );
}
