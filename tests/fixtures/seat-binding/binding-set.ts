/**
 * GH-422 fixture: the committed binding expectation, COMPUTED from
 * `.jaiship/config.yaml` rather than transcribed (test plan §6.3).
 *
 * The seat resolution is the narrowed binding rule of DEC-14, written out here
 * so the assertion is not a call into the production resolver under test; the
 * name is the production derivation, because TC-SEATB-CONF-003 requires the
 * derived names to come from the one production function.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import { resolveBrandIdentity } from "../../../packages/core/src/branding/index";
import type { ProviderProfileConfiguration } from "../../../packages/core/src/contracts/index";
import { envRecordNameForAgent } from "../../../packages/core/src/provider/profile-env-record";
import { parseProfileConfiguration } from "../../../packages/core/src/provider/validate";

/** The committed block's pinned working name (A-6, ruling R17). */
export const PINNED_WORKING_NAME = "jaiship";

const brand = resolveBrandIdentity({ workingName: PINNED_WORKING_NAME });
if (!brand.ok) throw new Error("the pinned working name does not resolve");

/** The prefix the committed block uses (`JAISHIP_`). */
export const NAME_PREFIX = brand.value.environmentPrefix;

export const readProfiles = (root: string = process.cwd()): ProviderProfileConfiguration => {
  const parsed = parseProfileConfiguration(
    parseYaml(readFileSync(join(root, ".jaiship/config.yaml"), "utf8")),
  );
  if (!parsed.ok) throw new Error("the committed profile configuration does not parse");
  return parsed.config;
};

/** The union of every profile's seats, every override key and the checkout list. */
export const rosterOf = (
  profiles: ProviderProfileConfiguration,
  checkoutAgents: readonly string[],
): readonly string[] => {
  const agents = new Set<string>();
  for (const profile of Object.values(profiles.profiles)) {
    for (const seat of Object.keys(profile.seats)) agents.add(seat);
    for (const agent of Object.keys(profile.agentOverrides)) agents.add(agent);
  }
  for (const agent of checkoutAgents) agents.add(agent);
  return [...agents].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
};

export type ExpectedBinding = {
  readonly agent: string;
  readonly seat: string | null;
  readonly model: string | null;
  readonly variable: string;
};

/** ONE row per roster agent, computed by the rule (never a literal table). */
export const expectedBindings = (
  profiles: ProviderProfileConfiguration,
  profileName: string,
  checkoutAgents: readonly string[],
  seatModels?: Readonly<Record<string, string>>,
  namePrefix: string = NAME_PREFIX,
): readonly ExpectedBinding[] => {
  const profile = profiles.profiles[profileName];
  const roster = rosterOf(profiles, checkoutAgents);
  return roster.map((agent) => {
    const variable = envRecordNameForAgent(agent, namePrefix);
    if (profile === undefined) return { agent, seat: null, model: null, variable };
    const declared = Object.keys(profile.seats);
    const seat =
      profile.agentOverrides[agent] ??
      (profile.seats[agent] !== undefined
        ? agent
        : declared.length === 1
          ? declared[0]
          : undefined);
    if (seat === undefined) return { agent, seat: null, model: null, variable };
    const model = seatModels?.[seat] ?? profile.seats[seat]?.model ?? null;
    return { agent, seat, model, variable };
  });
};

/** Deep-clone a configuration with every key map rebuilt in reverse insertion order. */
export const reverseKeyOrder = (
  profiles: ProviderProfileConfiguration,
): ProviderProfileConfiguration => {
  const reverse = <T>(map: Readonly<Record<string, T>>): Record<string, T> =>
    Object.fromEntries(Object.entries(map).reverse());
  return {
    ...profiles,
    tiers: reverse(profiles.tiers),
    profiles: Object.fromEntries(
      Object.entries(profiles.profiles)
        .reverse()
        .map(([name, profile]) => [
          name,
          {
            ...profile,
            seats: reverse(profile.seats),
            agentOverrides: reverse(profile.agentOverrides),
          },
        ]),
    ),
  };
};
