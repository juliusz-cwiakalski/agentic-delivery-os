/**
 * TC-XPLAN-007 cloneKey grammar table (AC-F1-6, DEC-15): the delivered
 * `^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?-[0-9a-f]{8}$` grammar, rejected shapes and
 * accepted boundary keys.
 */
import { API_MEMBER } from "../../cross-repository/constants";
import { memberSpec, planYaml } from "../../cross-repository/plan";

export type GrammarCase = {
  readonly name: string;
  readonly cloneKey: string;
};

const plan = (cloneKey: string): string =>
  planYaml({ members: [memberSpec(API_MEMBER, { cloneKey })] });

export const REJECTED_CLONE_KEYS: readonly GrammarCase[] = [
  { name: "missing hex suffix", cloneKey: "api-service" },
  { name: "uppercase prefix", cloneKey: "API-service-1a2b3c4d" },
  { name: "leading hyphen", cloneKey: "-api-1a2b3c4d" },
  { name: "trailing hyphen", cloneKey: "api--1a2b3c4d" },
  { name: "embedded space", cloneKey: "api service-1a2b3c4d" },
  { name: "nine hex suffix", cloneKey: "api-1a2b3c4d5" },
  { name: "underscore", cloneKey: "api_service-1a2b3c4d" },
  { name: "seven hex suffix", cloneKey: "api-1a2b3c4" },
];

export const ACCEPTED_CLONE_KEYS: readonly GrammarCase[] = [
  { name: "minimal matching key", cloneKey: "a-00000000" },
  { name: "multi-segment key", cloneKey: "api-service-1a2b3c4d" },
  { name: "minted fixture key", cloneKey: API_MEMBER.cloneKey },
];

/** The rejected-key plan for one case. */
export const rejectedPlan = (name: string): string => {
  const fixture = REJECTED_CLONE_KEYS.find((candidate) => candidate.name === name);
  if (fixture === undefined) throw new Error(`unknown grammar case ${name}`);
  return plan(fixture.cloneKey);
};

/** The accepted-key plan for one case. */
export const acceptedPlan = (name: string): string => {
  const fixture = ACCEPTED_CLONE_KEYS.find((candidate) => candidate.name === name);
  if (fixture === undefined) throw new Error(`unknown grammar case ${name}`);
  return plan(fixture.cloneKey);
};
