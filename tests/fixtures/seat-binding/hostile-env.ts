/**
 * GH-422 Appendix C fixture (TC-SEATB-CONF-002): the hostile launching
 * environment and the exact expected child key set.
 *
 * Every value is fabricated and unmistakable. Both delivered legacy seat-family
 * forms are planted (the pre-rename in-grammar `OC_ADOS_AGENT_<TOKEN>_MODEL`
 * family with `OC_ADOS_MODEL_PROFILE`, and bare `ADOS_*` names), beside the
 * generic harness names and one provider-specific name.
 */

/** The delivered four declared names, all present so the child set is fixed. */
export const DELIVERED_ENVIRONMENT = {
  PATH: "/usr/local/bin:/usr/bin:/bin",
  HOME: "/tmp/probe-home",
  TMPDIR: "/tmp/probe-tmp",
  DELIVERY_WORK_PATH: "/tmp/probe-lane",
} as const;

/** The one provider-specific name the fixture plants. */
export const PROVIDER_SPECIFIC_MODEL_VARIABLE = "ZAI_CODING_PLAN_MODEL";

/** The generic harness names, including the delivered fixture's own generics. */
export const GENERIC_HOSTILE_NAMES = [
  "HARNESS_MODEL",
  "HARNESS_SMALL_MODEL",
  "OC_ADOS_MAIN_MODEL",
  "OC_ADOS_SMALL_MODEL",
  PROVIDER_SPECIFIC_MODEL_VARIABLE,
] as const;

/** The bare legacy family (`ADOS_ → JAISHIP_` mapping surface). */
export const BARE_LEGACY_NAMES = [
  "ADOS_AGENT_CODER_MODEL",
  "ADOS_AGENT_RUNNER_MODEL",
  "ADOS_MODEL",
] as const;

/** The pre-rename in-grammar legacy names for every token. */
export const inGrammarLegacyNames = (agent: string): readonly string[] => {
  const token = agent
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return [`OC_ADOS_AGENT_${token}_MODEL`];
};

export type HostileEnvironment = {
  readonly parent: Readonly<Record<string, string>>;
  readonly productNames: readonly string[];
  readonly hostileNames: readonly string[];
  readonly expectedChildKeys: readonly string[];
};

/**
 * Build the hostile parent for one binding set's variable names. The product
 * names are the 24 agent-keyed names the block declares; every other planted
 * name is undeclared and must be absent from the child.
 */
export const hostileEnvironment = (
  bindingVariables: readonly string[],
  agents: readonly string[],
): HostileEnvironment => {
  const parent: Record<string, string> = { ...DELIVERED_ENVIRONMENT };
  bindingVariables.forEach((name, index) => {
    parent[name] = `hostile/not-the-profile-model-${index}`;
  });
  const inGrammar = agents.flatMap((agent) => inGrammarLegacyNames(agent));
  parent.OC_ADOS_MODEL_PROFILE = "hostile/legacy-profile";
  inGrammar.forEach((name, index) => {
    parent[name] = `hostile/legacy-model-${index}`;
  });
  BARE_LEGACY_NAMES.forEach((name, index) => {
    parent[name] = `hostile/bare-model-${index}`;
  });
  GENERIC_HOSTILE_NAMES.forEach((name, index) => {
    parent[name] = `hostile/generic-model-${index}`;
  });
  const hostileNames = [
    ...inGrammar,
    "OC_ADOS_MODEL_PROFILE",
    ...BARE_LEGACY_NAMES,
    ...GENERIC_HOSTILE_NAMES,
  ];
  return {
    parent,
    productNames: [...bindingVariables],
    hostileNames,
    expectedChildKeys: [...Object.keys(DELIVERED_ENVIRONMENT), ...bindingVariables].sort(),
  };
};
